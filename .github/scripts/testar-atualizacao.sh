#!/usr/bin/env bash
# Instala o KINUA do zero em uma cópia descartável e atualiza com ops/atualizar.sh.
# Depois publica versões quebradas e exige que o comando pare sem estragar nada.
set -euo pipefail
source="$(git rev-parse --show-toplevel)"
work="$(mktemp -d)"
export COMPOSE_PROJECT_NAME=kinua-atualizacao
cleanup() {
  (cd "$work/servidor" && docker compose --profile '*' down -v --remove-orphans > /dev/null 2>&1) || true
  rm -rf "$work"
}
trap cleanup EXIT

export GIT_AUTHOR_NAME=teste GIT_AUTHOR_EMAIL=teste@kinua.test
export GIT_COMMITTER_NAME=teste GIT_COMMITTER_EMAIL=teste@kinua.test
git clone --quiet --bare "$source" "$work/origem.git"
git -C "$work/origem.git" update-ref refs/heads/main "$(git rev-parse HEAD)"
git clone --quiet --branch main "$work/origem.git" "$work/autor"
git clone --quiet --branch main "$work/origem.git" "$work/servidor"
cd "$work/servidor"
cat > .env <<ENV
COMPOSE_PROFILES=backup
POSTGRES_PASSWORD=$(openssl rand -hex 16)
SECRETS_KEY=$(openssl rand -base64 32)
RESTIC_REPOSITORY=/var/lib/kinua-backup/teste
RESTIC_PASSWORD=so-de-teste
ENV

fail() { echo "ERRO: $1" >&2; exit 1; }
# Publica na main o que mudou na pasta do autor.
publish() {
  git -C "$work/autor" add -A
  git -C "$work/autor" commit --quiet -m "$1"
  git -C "$work/autor" push --quiet origin main
}
running() {
  docker compose exec -T backend python -c \
    'import json, urllib.request; print(json.load(urllib.request.urlopen("http://localhost:8000/version"))["release"])'
}
table() { docker compose exec -T db psql -U biometria -Atc "SELECT to_regclass('$1')"; }
expect_failure() {
  if ops/atualizar.sh > "$work/log" 2>&1; then
    cat "$work/log"
    fail "a atualização aceitou: $1"
  fi
  cat "$work/log"
  grep -q "$2" "$work/log" || fail "faltou dizer: $2"
}

echo '--- Instalação do zero'
ops/atualizar.sh
first="$(git rev-parse HEAD)"
[ "$(running)" = "$first" ] || fail 'a versão no ar não é a pedida'

echo '--- Migração quebrada: a versão de antes continua'
head="$(cd "$work/autor/backend" && grep -ohP "^revision(: str)? = ['\"]\K[^'\"]+" migrations/versions/*.py | sort | tail -1)"
broken="$work/autor/backend/migrations/versions/zz_quebrada.py"
cat > "$broken" <<PY
from alembic import op
revision = "zzquebrada"
down_revision = "$head"
branch_labels = depends_on = None
def upgrade():
    op.execute("CREATE TABLE pela_metade (id int)")
    op.execute("SELECT 1 / 0")
def downgrade():
    pass
PY
publish 'migração quebrada'
expect_failure 'migração quebrada' 'A versão de antes continua no ar e nenhum dado mudou'
[ "$(running)" = "$first" ] || fail 'a versão de antes saiu do ar'
[ "$(git rev-parse HEAD)" = "$first" ] || fail 'a pasta não voltou para a versão de antes'
[ -z "$(table pela_metade)" ] || fail 'o banco mudou pela metade'
[ -n "$(docker compose ps -q --status running worker)" ] || fail 'o processador ficou parado'
grep -q 'KINUA backup: PASS' "$work/log" || fail 'não houve cópia antes'

echo '--- API que não sobe: explica como voltar'
rm "$broken"
echo 'raise SystemExit("quebrada de propósito")' >> "$work/autor/backend/app/main.py"
publish 'API quebrada'
expect_failure 'API quebrada' "ops/atualizar.sh $first"
ops/atualizar.sh "$first"
[ "$(running)" = "$first" ] || fail 'não voltou para a versão de antes'

echo '--- Arquivo mudado à mão no servidor'
echo '# mudança à mão' >> compose.yaml
expect_failure 'arquivo mudado' 'há arquivos do sistema mudados'
git checkout --quiet compose.yaml

echo 'PASS'
