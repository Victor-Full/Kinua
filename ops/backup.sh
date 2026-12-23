#!/bin/sh
# Cópia de segurança do banco e dos arquivos, criptografada antes de sair do servidor.
#
#   kinua-backup            uma cópia agora
#   kinua-backup --daily    uma por dia, na hora de BACKUP_HOUR (UTC)
#
# Ver docs/backup-recovery.md.
set -eu

log() {
  printf '%s KINUA backup: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

: "${BACKUP_DATABASE_URL:?Defina BACKUP_DATABASE_URL (o dono das tabelas)}"
: "${RESTIC_REPOSITORY:?Defina RESTIC_REPOSITORY (onde guardar as cópias)}"
: "${RESTIC_PASSWORD:?Defina RESTIC_PASSWORD (a senha que abre as cópias)}"
MEDIA_DIR="${MEDIA_DIR:-/media}"
STATE_DIR="${STATE_DIR:-/var/lib/kinua-backup}"
KEEP="${BACKUP_KEEP:-}"
DB_URL="postgresql://${BACKUP_DATABASE_URL#*://}"

backup() (
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT HUP INT TERM
  mkdir "$work/kinua"

  # Só cria o repositório se ele não existe. Senha errada ou falta de rede param aqui.
  if ! restic cat config > /dev/null 2> "$work/error"; then
    if grep -qiE 'unable to open config file|does not exist' "$work/error"; then
      restic init > /dev/null
      log "repositório criado"
    else
      cat "$work/error" >&2
      exit 1
    fi
  fi

  # Primeiro o banco, depois os arquivos: todo arquivo citado no banco já existe.
  # Sem compressão no pg_dump: assim só o que mudou é enviado, e o restic comprime.
  pg_dump "$DB_URL" --format=custom --compress=0 --no-owner --no-privileges \
    --file="$work/kinua/banco.custom"
  pg_restore --list "$work/kinua/banco.custom" > /dev/null
  version="$(psql "$DB_URL" -Atc 'SELECT version_num FROM alembic_version')"
  [ -n "$version" ] || { log "banco sem versão do Alembic; cópia recusada" >&2; exit 1; }

  run="$(date -u +%Y%m%dT%H%M%SZ)"
  (cd "$work" && restic backup --quiet --host kinua --tag banco --tag "$run" kinua)
  if [ -d "$MEDIA_DIR" ]; then
    (cd "$MEDIA_DIR" && restic backup --quiet --host kinua --tag arquivos --tag "$run" .)
  else
    log "pasta de arquivos não encontrada: $MEDIA_DIR" >&2
    exit 1
  fi

  # Lê de volta uma parte sorteada, para achar defeito antes de precisar da cópia.
  restic check --quiet --read-data-subset=2%
  if [ -n "$KEEP" ]; then
    # shellcheck disable=SC2086 -- são várias opções, separadas por espaço.
    restic forget --quiet --host kinua --group-by host,paths $KEEP --prune
  fi
  mkdir -p "$STATE_DIR"
  date -u +%s > "$STATE_DIR/last-success"
  log "PASS cópia=$run estrutura=$version"
)

if [ "${1:-}" != "--daily" ]; then
  backup
  exit
fi

log "uma cópia por dia, às ${BACKUP_HOUR:-6}h UTC"
last="$(cat "$STATE_DIR/last-success" 2> /dev/null || echo 0)"
# Servidor novo, ou que ficou desligado na hora da cópia: não espera até amanhã.
if [ $(($(date -u +%s) - last)) -gt 86400 ]; then
  "$0" || log "FALHOU. Nova tentativa na próxima hora marcada; veja a mensagem acima." >&2
fi
while :; do
  now="$(date -u +%s)"
  next=$((now - now % 86400 + ${BACKUP_HOUR:-6} * 3600))
  [ "$next" -gt "$now" ] || next=$((next + 86400))
  # Em segundo plano, para o container parar na hora quando pedirem.
  sleep $((next - now)) &
  wait $!
  # Em outro processo: dentro de um `||`, o shell ignoraria os erros do meio.
  "$0" || log "FALHOU. Nova tentativa na próxima hora marcada; veja a mensagem acima." >&2
done
