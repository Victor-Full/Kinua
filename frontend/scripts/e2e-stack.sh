#!/usr/bin/env bash
# Sobe a stack completa (PostgreSQL já existente + backend + worker + frontend)
# com dados 100% sintéticos e roda a suíte Playwright.
#
# NUNCA aponte E2E_DATABASE_URL para um banco com pacientes reais.
#
# Uso local:
#   E2E_DATABASE_URL=postgresql+psycopg://user:senha@127.0.0.1:5432/kinua_e2e \
#     frontend/scripts/e2e-stack.sh [argumentos do playwright]
#
# Sem argumentos roda a suíte inteira no Chrome.
# E2E_EXTRA_BROWSERS=1 roda também Firefox e Android (o CI faz isso no Linux).
# "zap" troca o Playwright pela varredura de segurança (scripts/zap-scan.sh).
# iPhone e iPad só rodam completos no macOS: --project=iphone --project=ipad.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
: "${E2E_DATABASE_URL:?Defina E2E_DATABASE_URL (banco descartável, só dados sintéticos)}"
PYTHON="${E2E_PYTHON:-python3}"
WORK="${E2E_WORKDIR:-$(mktemp -d)}"
BACKEND_PORT="${E2E_BACKEND_PORT:-8000}"
FRONTEND_PORT="${E2E_FRONTEND_PORT:-3000}"
SMTP_TEST_PORT="${E2E_SMTP_PORT:-1025}"
MAIL_PORT="${E2E_MAIL_PORT:-8025}"
BASE_URL="http://127.0.0.1:${FRONTEND_PORT}"
# Senha descartável gerada a cada execução; só existe neste banco sintético.
PASSWORD="${E2E_PASSWORD:-E2e-$(openssl rand -hex 12)}"
PLATFORM_PASSWORD="${E2E_PLATFORM_PASSWORD:-E2e-$(openssl rand -hex 12)}"

# Um servidor antigo na porta faria os testes rodarem contra o código errado.
for port in "$BACKEND_PORT" "$FRONTEND_PORT" "$SMTP_TEST_PORT" "$MAIL_PORT"; do
  if (exec 3<> "/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
    echo "Porta $port já está em uso. Encerre o processo antes de rodar."
    exit 1
  fi
done

mkdir -p "$WORK/media" "$WORK/demo-media" "$WORK/logs"
PIDS=()
cleanup() {
  for pid in "${PIDS[@]:-}"; do kill "$pid" 2>/dev/null || true; done
  wait 2>/dev/null || true
}
trap cleanup EXIT

export ENVIRONMENT=development APP_MODE=development ALLOW_DEMO_SEED=false
export DATABASE_URL="$E2E_DATABASE_URL"
export STORAGE_BACKEND=local STORAGE_DIR="$WORK/media"
export ALLOWED_ORIGINS="$BASE_URL,http://localhost:${FRONTEND_PORT}"
export SECURE_COOKIES=false
export SMTP_HOST=127.0.0.1 SMTP_PORT="$SMTP_TEST_PORT" SMTP_SECURITY=none
# As senhas de teste são fictícias, e o resultado não pode depender da internet.
export CHECK_LEAKED_PASSWORDS=false
# As outras telas entram só com a senha. two-factor.spec liga a verificação de uma pessoa.
export REQUIRE_TWO_FACTOR=false
export POSE_MODEL_PATH="${POSE_MODEL_PATH:-$WORK/models/pose_landmarker_lite.task}"

echo "==> Fixtures (imagem pública de exemplo do MediaPipe, sem dados reais)"
FIXTURES="$WORK/fixtures"
mkdir -p "$FIXTURES"
curl -fsSL -o "$FIXTURES/pose.jpg" https://storage.googleapis.com/mediapipe-assets/pose.jpg
ffmpeg -loglevel error -y -loop 1 -i "$FIXTURES/pose.jpg" -t 12 -r 15 \
  -vf "scale=640:-2,format=yuv420p" "$FIXTURES/camera.y4m"

echo "==> Caixa de e-mails de teste (Mailpit, a mesma versão do compose.yaml)"
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) MAILPIT=linux-amd64 SUM=f4c0d62fcb32faa9747037990dc7667a255224055c9ed482511448fd85e94e20 ;;
  Darwin-arm64) MAILPIT=darwin-arm64 SUM=b4a10f859ceaef30f19aa320571a4ea0c885d127e67dcede2bb4da66dd15443a ;;
  *) echo "Sem Mailpit para $(uname -sm)."; exit 1 ;;
esac
mkdir -p "$WORK/mailpit"
curl -fsSL --retry 3 -o "$WORK/mailpit.tar.gz" \
  "https://github.com/axllent/mailpit/releases/download/v1.35.1/mailpit-$MAILPIT.tar.gz"
echo "$SUM  $WORK/mailpit.tar.gz" | shasum -a 256 -c -
tar -xzf "$WORK/mailpit.tar.gz" -C "$WORK/mailpit" mailpit
"$WORK/mailpit/mailpit" --smtp "127.0.0.1:$SMTP_TEST_PORT" --listen "127.0.0.1:$MAIL_PORT" \
  --disable-version-check > "$WORK/logs/mailpit.log" 2>&1 &
PIDS+=($!)

echo "==> Backend: migrações, modelo e usuários sintéticos"
cd "$ROOT/backend"
"$PYTHON" -m alembic upgrade head
"$PYTHON" -m app.vision.provider
# Falha cedo, com o erro real, se faltar biblioteca nativa do MediaPipe.
"$PYTHON" -c "from app.vision.provider import MediaPipePoseProvider as P; P().close()"
BOOTSTRAP_PASSWORD="$PASSWORD" "$PYTHON" -m app.seed --email admin@qa.local
BOOTSTRAP_PASSWORD="$PLATFORM_PASSWORD" "$PYTHON" -m app.seed --platform-admin --email platform@qa.local
# access.spec e demo.spec usam este admin global com a mesma senha do admin da clínica.
BOOTSTRAP_PASSWORD="$PASSWORD" "$PYTHON" -m app.seed --platform-admin --email platform@kinua.local

"$PYTHON" -m uvicorn app.main:app --host 127.0.0.1 --port "$BACKEND_PORT" \
  > "$WORK/logs/backend.log" 2>&1 &
PIDS+=($!)
"$PYTHON" -m app.jobs > "$WORK/logs/worker.log" 2>&1 &
PIDS+=($!)

echo "==> Frontend: build e start"
cd "$ROOT/frontend"
if [ "${E2E_SKIP_BUILD:-0}" != "1" ]; then
  npm run prepare:vision
  BACKEND_URL="http://127.0.0.1:${BACKEND_PORT}" npm run build
fi
BACKEND_URL="http://127.0.0.1:${BACKEND_PORT}" PORT="$FRONTEND_PORT" CATALOGO=1 node scripts/start.mjs \
  > "$WORK/logs/frontend.log" 2>&1 &
PIDS+=($!)

for url in "http://127.0.0.1:${BACKEND_PORT}/health" "$BASE_URL/robots.txt" "http://127.0.0.1:${MAIL_PORT}/readyz"; do
  for _ in $(seq 1 60); do
    curl -fs "$url" > /dev/null && break
    sleep 1
  done
  curl -fs "$url" > /dev/null || { echo "Serviço não subiu: $url"; tail -n 50 "$WORK"/logs/*.log; exit 1; }
done

echo "==> Testes"
status=0
E2E_ISOLATED=1 \
E2E_BASE_URL="$BASE_URL" \
E2E_BACKEND_URL="http://127.0.0.1:${BACKEND_PORT}" \
E2E_MAIL_URL="http://127.0.0.1:${MAIL_PORT}" \
E2E_EMAIL=admin@qa.local \
E2E_PASSWORD="$PASSWORD" \
E2E_PLATFORM_PASSWORD="$PLATFORM_PASSWORD" \
E2E_IMAGE="$FIXTURES/pose.jpg" \
E2E_CAMERA_FILE="$FIXTURES/camera.y4m" \
E2E_PYTHON="$PYTHON" \
E2E_BACKEND="$ROOT/backend" \
E2E_DEMO_DATABASE="$E2E_DATABASE_URL" \
E2E_DEMO_STORAGE="$WORK/demo-media" \
  bash -c '
    if [ "${1:-}" = "zap" ]; then exec scripts/zap-scan.sh; fi
    if [ "$#" -gt 0 ]; then
      # Sem projeto escolhido, só o Chrome, que roda a suíte inteira.
      case " $* " in *" --project"*) ;; *) set -- --project=chrome "$@" ;; esac
      exec npx playwright test "$@"
    fi
    # demo.spec conta as clínicas demo do banco; precisa rodar antes de
    # demo-auth.spec, que cria outras clínicas demo no mesmo banco sintético.
    # Uma falha não esconde as outras: todas as partes rodam até o fim.
    failed=0
    npx playwright test --project=chrome e2e/demo.spec.ts || failed=1
    npx playwright test --project=chrome --grep-invert "isolated demo seed" || failed=1
    if [ "${E2E_EXTRA_BROWSERS:-0}" = "1" ]; then
      npx playwright test --project=firefox --project=android || failed=1
    fi
    exit "$failed"
  ' _ "$@" || status=$?

if [ "$status" -ne 0 ]; then
  echo "==> Falhou. Últimas linhas dos logs:"
  tail -n 40 "$WORK"/logs/*.log
  echo "==> Vídeos recebidos, recusados e na fila:"
  grep -h '"event": "video_' "$WORK"/logs/*.log || true
  echo "==> Jobs de vídeo:"
  (cd "$ROOT/backend" && "$PYTHON" -c "
from sqlalchemy import select
from app import models as m
from app.core.database import owner_sessions
with owner_sessions()() as db:
    for j in db.scalars(select(m.ProcessingJob).order_by(m.ProcessingJob.created_at)):
        print(j.state, round(j.progress, 2), j.created_at, j.updated_at, j.error)
") || true
fi
exit "$status"
