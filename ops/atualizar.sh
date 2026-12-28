#!/usr/bin/env bash
# Atualiza o KINUA no servidor: copia os dados, atualiza o banco, sobe a versão
# e confere. Se algo falhar, para e diz o que fazer.
#
#   ops/atualizar.sh                 última versão aprovada (origin/main)
#   ops/atualizar.sh a1b2c3d         uma versão específica
#   ops/atualizar.sh --sem-copia     sem cópia antes (só com a sua decisão)
#
# Tudo dentro de main: o Git troca este arquivo enquanto ele roda.
set -Eeuo pipefail

say() { printf '\n[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }

stop() {
  trap - ERR
  printf '\nPAROU: %s\n' "$1" >&2
  shift
  printf '  %s\n' "$@" >&2
  exit 1
}

# O que fazer depende de até onde chegou.
explain() {
  trap - ERR
  [ "$BASH_SUBSHELL" = 0 ] || exit 1
  printf '\nFALHOU: %s. A mensagem de erro está acima.\n' "$step" >&2
  if [ "$switched" = no ]; then
    # Mesma pasta e mesmo processador de antes.
    git checkout --quiet --detach "$before" || true
    [ "$worker_stopped" = no ] || docker compose start worker > /dev/null 2>&1 || true
    printf '  %s\n' \
      'A versão de antes continua no ar e nenhum dado mudou.' \
      'Corrija o motivo e rode ops/atualizar.sh de novo.' >&2
  else
    docker compose ps -a >&2 || true
    printf '  %s\n' \
      'Veja o motivo:  docker compose logs --tail 80 backend worker frontend' >&2
    if [ "$schema_before" = "$(schema || true)" ]; then
      printf '  %s\n' \
        'O banco não mudou nesta atualização. Para voltar à versão de antes:' \
        "  ops/atualizar.sh $before" >&2
    else
      printf '  %s\n' \
        'O banco mudou, então a versão de antes não serve mais.' \
        'Corrija em uma versão nova e atualize de novo. Os dados estão na cópia feita agora.' >&2
    fi
  fi
  printf '  %s\n' 'Guia: docs/avisos.md' >&2
  exit 1
}

# Valor do .env, já com os padrões do Compose.
setting() { docker compose config --environment | sed -n "s/^$1=//p"; }

query() {
  # shellcheck disable=SC2016
  docker compose exec -T db sh -c 'psql -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "$1"' - "$1" < /dev/null
}

# Versão da estrutura do banco. Vazio: ainda não foi criado.
schema() {
  local table
  table="$(query "SELECT to_regclass('alembic_version')")" || return 1
  [ -z "$table" ] || query 'SELECT version_num FROM alembic_version'
}

main() {
  local copy=yes wanted='' argument
  for argument in "$@"; do
    case "$argument" in
      --sem-copia) copy=no ;;
      -*) stop "não conheço a opção $argument" 'Veja o começo deste arquivo.' ;;
      *) wanted="$argument" ;;
    esac
  done
  cd "$(dirname "${BASH_SOURCE[0]}")/.."

  # 1. Dá para começar?
  exec 9> .git/kinua-atualizar.lock
  flock -n 9 || stop 'já há uma atualização rodando' 'Espere ela terminar.'
  [ -f .env ] || stop 'falta o arquivo .env' 'Veja docs/deployment.md.'
  [ -z "$(git status --porcelain --untracked-files=no)" ] ||
    stop 'há arquivos do sistema mudados aqui' \
      'Veja quais com: git status' 'Mudança no sistema entra por PR, nunca direto no servidor.'
  local free
  free="$(($(df -Pk . | awk 'NR == 2 {print $4}') / 1048576))"
  [ "$free" -ge 5 ] || stop "só há $free GB livres no disco, e são precisos 5" \
    'Veja "Disco enchendo" em docs/avisos.md.'
  docker compose config --quiet || stop 'o .env não está completo' 'O campo que falta está acima.'
  if [ "$copy" = yes ] && [ -z "$(setting RESTIC_REPOSITORY)" ]; then
    [ "$(setting ENVIRONMENT)" != production ] ||
      stop 'o backup não está ligado' 'Ligue antes: docs/backup-recovery.md.' \
        'Para atualizar sem cópia, por sua conta: ops/atualizar.sh --sem-copia'
    copy=no
  fi

  before="$(git rev-parse HEAD)" step='' switched=no worker_stopped=no schema_before=''
  trap explain ERR
  # Ctrl+C e conexão perdida também deixam tudo como estava.
  trap 'step="a atualização foi interrompida"; explain' INT TERM HUP

  # 2. Código e imagens, com o sistema no ar.
  step='baixar a versão'
  say 'Baixando a versão'
  git fetch --quiet origin main
  local target
  target="$(git rev-parse --verify --quiet "${wanted:-origin/main}^{commit}")"
  git log --oneline --no-decorate "$before..$target" | head -20
  git checkout --quiet --detach "$target"
  export KINUA_RELEASE="$target"
  step='montar a versão'
  say "Montando a versão ${target:0:7} (a atual continua no ar)"
  docker compose build --quiet
  docker compose pull --quiet --ignore-buildable
  docker compose up -d --wait --no-recreate db
  schema_before="$(schema)"

  # 3. O processador termina o vídeo em andamento e para. Depois, a cópia.
  step='parar o processador'
  if [ -n "$(docker compose ps -q worker)" ]; then
    say 'Esperando o processador terminar o vídeo em andamento (até 5 minutos)'
    worker_stopped=yes
    docker compose stop worker
  fi
  if [ -z "$schema_before" ]; then
    say 'Banco novo: ainda não há o que copiar'
  elif [ "$copy" = yes ]; then
    step='copiar os dados'
    say 'Copiando os dados'
    docker compose run --rm -T --entrypoint kinua-backup backup < /dev/null
  else
    say 'ATENÇÃO: sem cópia antes da atualização'
  fi

  # 4. Banco e versão nova. O banco muda inteiro ou não muda.
  step='atualizar o banco'
  say 'Atualizando o banco'
  docker compose run --rm -T --no-deps ${OWNER_DATABASE_URL:+-e OWNER_DATABASE_URL} \
    backend python -m alembic upgrade head < /dev/null
  switched=yes
  step='subir a versão'
  say 'Subindo a versão'
  docker compose up -d --remove-orphans
  # A configuração da porta de entrada vem de um arquivo: só vale depois de reiniciar.
  if [ -n "$(docker compose ps -q entrada)" ]; then docker compose restart entrada; fi

  # 5. Conferência.
  step='conferir a versão'
  say 'Conferindo'
  docker compose up -d --wait --wait-timeout 240 db backend worker frontend
  curl -fsS --retry 10 --retry-delay 3 --retry-all-errors -o /dev/null http://127.0.0.1:3000/api/health
  docker compose exec -T backend python -c '
import json, sys, urllib.request
found = json.load(urllib.request.urlopen("http://localhost:8000/version"))["release"]
sys.exit(None if found == sys.argv[1] else f"No ar está a versão {found}")' "$target" < /dev/null
  local broken
  broken="$(docker compose ps -a --format '{{.Service}} {{.State}}' | grep -v ' running$' || true)"
  [ -z "$broken" ] || { echo "Parado: $broken" >&2; false; }

  trap - ERR INT TERM HUP
  # Só as imagens antigas do KINUA.
  docker image prune -f --filter "label=com.docker.compose.project=$(docker compose config --format json | sed -n 's/^  "name": "\(.*\)",$/\1/p')" > /dev/null || true
  say "Pronto: versão ${target:0:7} no ar. Entre no sistema e abra uma avaliação para conferir."
}

main "$@"
