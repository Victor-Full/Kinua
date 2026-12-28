#!/usr/bin/env bash
# Instala pacotes do Ubuntu no CI. O servidor de pacotes às vezes para de responder,
# e o apt espera sem limite: aqui cada tentativa de baixar tem tempo máximo.
set -euo pipefail

download() {
  sudo timeout -k 10 60 apt-get -o Acquire::http::Timeout=20 update &&
    sudo timeout -k 10 180 apt-get -o Acquire::http::Timeout=20 install -y --download-only "$@"
}

for attempt in 1 2 3; do
  if download "$@"; then
    exec sudo apt-get install -y "$@"
  fi
  echo "Tentativa $attempt de baixar os pacotes falhou."
  # O espelho da Azure às vezes fica a 80 KB/s: as próximas usam o servidor oficial.
  sudo sed -i 's|azure\.archive\.ubuntu\.com|archive.ubuntu.com|' \
    $(ls /etc/apt/apt-mirrors.txt /etc/apt/sources.list /etc/apt/sources.list.d/*.sources 2> /dev/null)
  sleep 5
done
exit 1
