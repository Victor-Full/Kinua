#!/bin/sh
# Prova que a cópia volta: restaura banco e arquivos em lugar descartável e
# confere a impressão digital (SHA-256) de cada foto e vídeo citado no banco.
#
#   kinua-restore-drill             tudo, em RESTORE_DATABASE_URL, que é APAGADO
#   kinua-restore-drill --monthly   sozinho, em um banco criado e apagado aqui,
#                                   com até DRILL_FILES arquivos sorteados
#
# Ver docs/backup-recovery.md.
set -eu

log() {
  printf '%s KINUA restauração: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}
fail() {
  log "FALHOU: $*" >&2
  exit 1
}

SAMPLE=""
if [ "${1:-}" = "--monthly" ]; then
  : "${BACKUP_DATABASE_URL:?Defina BACKUP_DATABASE_URL (o dono das tabelas)}"
  owner="postgresql://${BACKUP_DATABASE_URL#*://}"
  SAMPLE="${DRILL_FILES:-300}"
  # A cópia, o banco restaurado e uma folga, no mesmo disco do banco em uso.
  size="$(psql "$owner" -Atc 'SELECT pg_database_size(current_database()) / 1024')"
  free="$(df -Pk "${TMPDIR:-/tmp}" | awk 'NR == 2 { print $4 }')"
  [ "$free" -gt $((size * 3 + 2097152)) ] || fail "pouco espaço em disco para o teste"
  scratch="kinua_teste_restauracao"
  psql "$owner" -qc "DROP DATABASE IF EXISTS $scratch WITH (FORCE)" 2> /dev/null ||
    fail "não consegui preparar o banco do teste"
  psql "$owner" -qc "CREATE DATABASE $scratch" ||
    fail "o dono do banco precisa poder criar bancos (CREATEDB)"
  trap 'psql "$owner" -qc "DROP DATABASE IF EXISTS $scratch WITH (FORCE)" > /dev/null 2>&1' EXIT HUP INT TERM
  RESTORE_DATABASE_URL="${owner%/*}/$scratch"
  RESTORE_DRILL_CONFIRM=KINUA_DISPOSABLE_ONLY
fi

[ "${RESTORE_DRILL_CONFIRM:-}" = "KINUA_DISPOSABLE_ONLY" ] ||
  fail "defina RESTORE_DRILL_CONFIRM=KINUA_DISPOSABLE_ONLY"
: "${RESTORE_DATABASE_URL:?Defina RESTORE_DATABASE_URL (banco descartável)}"
: "${RESTIC_REPOSITORY:?Defina RESTIC_REPOSITORY}"
: "${RESTIC_PASSWORD:?Defina RESTIC_PASSWORD}"
TARGET="postgresql://${RESTORE_DATABASE_URL#*://}"

# O endereço pode ser escrito de vários jeitos: quem diz se é o mesmo banco é ele.
identity() {
  psql "$1" -Atc "SELECT (SELECT system_identifier FROM pg_control_system()) || '/' || current_database()"
}
for source in "${BACKUP_DATABASE_URL:-}" "${DATABASE_URL:-}"; do
  [ -n "$source" ] || continue
  origin="$(identity "postgresql://${source#*://}")" || fail "não consegui conferir a origem"
  [ "$origin" != "$(identity "$TARGET")" ] || fail "o destino é o banco em uso"
done

work="$(mktemp -d)"
clean() {
  rm -rf "$work"
  [ -z "$SAMPLE" ] ||
    psql "$owner" -qc "DROP DATABASE IF EXISTS $scratch WITH (FORCE)" > /dev/null 2>&1
}
trap clean EXIT
trap 'exit 1' HUP INT TERM
started="$(date +%s)"

restic restore latest --quiet --host kinua --tag banco --target "$work/banco"
pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error \
  --dbname="$TARGET" "$work/banco/kinua/banco.custom"

version="$(psql "$TARGET" -Atc 'SELECT version_num FROM alembic_version')"
[ -n "$version" ] || fail "banco sem versão do Alembic"

psql "$TARGET" -Atc \
  "SELECT sha256 || '  ' || storage_key FROM assessment_media ORDER BY storage_key" \
  > "$work/todos"
total="$(wc -l < "$work/todos" | tr -d ' ')"
if [ -n "$SAMPLE" ]; then
  shuf -n "$SAMPLE" "$work/todos" > "$work/lista"
  # Cada linha é "<sha256>  <arquivo>".
  set --
  while read -r _ file; do set -- "$@" --include "/$file"; done < "$work/lista"
else
  cp "$work/todos" "$work/lista"
  set --
fi
files="$(wc -l < "$work/lista" | tr -d ' ')"
if [ "$files" -gt 0 ]; then
  restic restore latest --quiet --host kinua --tag arquivos --target "$work/arquivos" "$@"
  (cd "$work/arquivos" && sha256sum -c "$work/lista" > "$work/result" 2>&1) || {
    grep -v ': OK$' "$work/result" | head -n 20 >&2
    fail "há foto ou vídeo ausente ou diferente do original"
  }
fi

patients="$(psql "$TARGET" -Atc 'SELECT count(*) FROM patients')"
log "PASS estrutura=$version pacientes=$patients arquivos_conferidos=$files de=$total segundos=$(($(date +%s) - started))"
if [ -n "$SAMPLE" ]; then
  mkdir -p "${STATE_DIR:=/var/lib/kinua-backup}"
  date -u +%s > "$STATE_DIR/last-drill"
fi
