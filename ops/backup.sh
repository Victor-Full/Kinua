#!/bin/sh
# Cópia de segurança do banco e dos arquivos, criptografada antes de sair do servidor.
#
#   kinua-backup            uma cópia agora
#   kinua-backup --forever  a cada BACKUP_EVERY_HOURS, a partir de BACKUP_HOUR (UTC),
#                           e uma restauração de teste por mês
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

  # Tranca deixada por uma cópia interrompida, por exemplo ao reiniciar o servidor.
  restic unlock --quiet

  # Primeiro o banco, depois os arquivos: todo arquivo citado no banco já existe.
  # Sem compressão no pg_dump: assim só o que mudou é enviado, e o restic comprime.
  pg_dump "$DB_URL" --format=custom --compress=0 --no-owner --no-privileges \
    --file="$work/kinua/banco.custom"
  pg_restore --list "$work/kinua/banco.custom" > /dev/null
  version="$(psql "$DB_URL" -Atc 'SELECT version_num FROM alembic_version')"
  [ -n "$version" ] || { log "banco sem versão do Alembic; cópia recusada" >&2; exit 1; }

  run="$(date -u +%Y%m%dT%H%M%SZ)"
  (cd "$work" && restic backup --quiet --host kinua --tag banco --tag "$run" kinua)
  if [ ! -d "$MEDIA_DIR" ]; then
    log "pasta de arquivos não encontrada: $MEDIA_DIR" >&2
    exit 1
  elif [ -n "$(find "$MEDIA_DIR" -type f | head -n 1)" ]; then
    (cd "$MEDIA_DIR" && restic backup --quiet --host kinua --tag arquivos --tag "$run" .)
  elif [ "$(psql "$DB_URL" -Atc 'SELECT count(*) FROM assessment_media')" = 0 ]; then
    log "sistema ainda sem fotos e vídeos: só o banco foi copiado"
  else
    log "a pasta de arquivos está vazia, mas o banco cita fotos ou vídeos: $MEDIA_DIR" >&2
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

if [ "${1:-}" != "--forever" ]; then
  backup
  exit
fi

EVERY="${BACKUP_EVERY_HOURS:-24}"
case "$EVERY" in
  1 | 2 | 3 | 4 | 6 | 8 | 12 | 24) ;;
  *) log "BACKUP_EVERY_HOURS precisa ser 1, 2, 3, 4, 6, 8, 12 ou 24" >&2; exit 1 ;;
esac
STEP=$((EVERY * 3600))
START=$((${BACKUP_HOUR:-6} * 3600))
RETRY=3600
MONTH=$((30 * 86400))

since() {
  echo $(($(date -u +%s) - $(cat "$STATE_DIR/$1" 2> /dev/null || echo 0)))
}

log "uma cópia a cada $EVERY h, a partir das ${BACKUP_HOUR:-6}h UTC"
wait_for=0
# Servidor novo, ou que ficou desligado na hora da cópia, não espera a próxima.
[ "$(since last-success)" -gt "$STEP" ] || wait_for=$STEP
while :; do
  if [ "$wait_for" -gt 0 ]; then
    now="$(date -u +%s)"
    # Só a espera normal segue o relógio; a de uma falha é de uma hora.
    [ "$wait_for" -lt "$STEP" ] || wait_for=$((STEP - (now - START) % STEP))
    # Em segundo plano, para o container parar na hora quando pedirem.
    sleep "$wait_for" &
    wait $!
  fi
  wait_for=$STEP
  # Em outro processo: dentro de um `||`, o shell ignoraria os erros do meio.
  if ! "$0"; then
    log "FALHOU. Nova tentativa em uma hora; veja a mensagem acima." >&2
    [ "$STEP" -le "$RETRY" ] || wait_for=$RETRY
  elif [ "$(since last-drill)" -gt "$MONTH" ]; then
    kinua-restore-drill --monthly ||
      log "RESTAURAÇÃO DE TESTE FALHOU. Repete depois da próxima cópia; veja a mensagem acima." >&2
  fi
done
