#!/bin/sh
# Prova que a cópia volta: restaura banco e arquivos em lugar descartável e
# confere a impressão digital (SHA-256) de cada foto e vídeo citado no banco.
#
# APAGA o banco de RESTORE_DATABASE_URL. Ver docs/backup-recovery.md.
set -eu

log() {
  printf '%s KINUA restauração: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}
fail() {
  log "FALHOU: $*" >&2
  exit 1
}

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
trap 'rm -rf "$work"' EXIT HUP INT TERM
started="$(date +%s)"

restic restore latest --quiet --host kinua --tag banco --target "$work/banco"
restic restore latest --quiet --host kinua --tag arquivos --target "$work/arquivos"
pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error \
  --dbname="$TARGET" "$work/banco/kinua/banco.custom"

version="$(psql "$TARGET" -Atc 'SELECT version_num FROM alembic_version')"
[ -n "$version" ] || fail "banco sem versão do Alembic"

psql "$TARGET" -Atc \
  "SELECT sha256 || '  ' || storage_key FROM assessment_media ORDER BY storage_key" \
  > "$work/lista"
files="$(wc -l < "$work/lista" | tr -d ' ')"
if [ "$files" -gt 0 ]; then
  (cd "$work/arquivos" && sha256sum -c "$work/lista" > "$work/result" 2>&1) || {
    grep -v ': OK$' "$work/result" | head -n 20 >&2
    fail "há foto ou vídeo ausente ou diferente do original"
  }
fi

patients="$(psql "$TARGET" -Atc 'SELECT count(*) FROM patients')"
log "PASS estrutura=$version pacientes=$patients arquivos_conferidos=$files segundos=$(($(date +%s) - started))"
