#!/usr/bin/env bash
# Faz uma cópia de um banco fictício, restaura em outro e confere os arquivos.
# Depois estraga um arquivo e exige que o teste de restauração perceba.
set -euo pipefail
image="$1"
work="$(mktemp -d)"
trap 'docker rm -f kinua-backup-db > /dev/null 2>&1 || true; docker run --rm -v "$work:/w" --entrypoint rm "$image" -rf /w/media /w/repo || true; rm -rf "$work"' EXIT

docker run -d --name kinua-backup-db -e POSTGRES_PASSWORD=teste postgres:17 > /dev/null
network=(--network container:kinua-backup-db)
for _ in $(seq 60); do
  docker exec kinua-backup-db pg_isready -h 127.0.0.1 -U postgres > /dev/null && break
  sleep 1
done

mkdir -p "$work/media/production" "$work/repo"
printf 'arquivo ficticio' > "$work/media/production/a.jpg"
sha="$(sha256sum "$work/media/production/a.jpg" | cut -d' ' -f1)"
docker exec kinua-backup-db psql -h 127.0.0.1 -U postgres -q \
  -c "CREATE TABLE alembic_version (version_num text)" \
  -c "INSERT INTO alembic_version VALUES ('teste')" \
  -c "CREATE TABLE patients (id int)" \
  -c "INSERT INTO patients VALUES (1), (2)" \
  -c "CREATE TABLE assessment_media (storage_key text, sha256 text)" \
  -c "INSERT INTO assessment_media VALUES ('production/a.jpg', '$sha')" \
  -c "CREATE DATABASE descartavel"

server=postgresql://postgres:teste@127.0.0.1:5432
run() {
  docker run --rm "${network[@]}" -v "$work/media:/media:ro" -v "$work/repo:/repo" \
    -e RESTIC_REPOSITORY=/repo -e RESTIC_PASSWORD=so-de-teste \
    -e BACKUP_DATABASE_URL="$server/postgres" \
    -e RESTORE_DATABASE_URL="$server/${target:-descartavel}" \
    -e RESTORE_DRILL_CONFIRM=KINUA_DISPOSABLE_ONLY \
    --entrypoint "$1" "$image" "${@:2}"
}

run kinua-backup
run kinua-restore-drill | tee "$work/log"
grep -q 'PASS estrutura=teste pacientes=2 arquivos_conferidos=1' "$work/log"

# O teste de todo mês cria e apaga o próprio banco.
run kinua-restore-drill --monthly | tee "$work/log"
grep -q 'PASS estrutura=teste pacientes=2 arquivos_conferidos=1 de=1' "$work/log"
if docker exec kinua-backup-db psql -h 127.0.0.1 -U postgres -Atc 'SELECT datname FROM pg_database' | grep teste_restauracao; then
  echo "O teste do mês deixou o banco dele para trás." >&2
  exit 1
fi

if target=postgres run kinua-restore-drill; then
  echo "O teste de restauração aceitou apagar o banco em uso." >&2
  exit 1
fi

printf 'estragado' > "$work/media/production/a.jpg"
run kinua-backup
for mode in "" --monthly; do
  if run kinua-restore-drill $mode; then
    echo "O teste de restauração não percebeu o arquivo estragado." >&2
    exit 1
  fi
done

# Pasta que não foi montada: não pode passar por sistema sem fotos.
rm "$work/media/production/a.jpg"
if run kinua-backup; then
  echo "A cópia aceitou a pasta de arquivos vazia." >&2
  exit 1
fi
echo "Cópia e restauração conferidas."
