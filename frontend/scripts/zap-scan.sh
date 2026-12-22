#!/usr/bin/env bash
# Varredura de segurança com o OWASP ZAP, com uma sessão de administrador da
# clínica sintética. Use pela stack: scripts/e2e-stack.sh zap
#
# ZAP_HOME: pasta do ZAP instalado. Sem ela, usa a imagem Docker.
set -euo pipefail

: "${E2E_ISOLATED:?Rode por scripts/e2e-stack.sh zap}"
cd "$(dirname "$0")/.."
REPORT="$PWD/test-results/zap"
mkdir -p "$REPORT"
chmod 777 "$REPORT"

SESSION="$(node scripts/zap-prepare.mjs "$REPORT/openapi.json")"
export ZAP_TARGET="$E2E_BASE_URL"
# O próprio ZAP põe este cabeçalho em todos os pedidos.
export ZAP_AUTH_HEADER=Cookie
export ZAP_AUTH_HEADER_VALUE="biometria_session=$SESSION"

status=0
if [ -n "${ZAP_HOME:-}" ]; then
  export ZAP_REPORT_DIR="$REPORT"
  "$ZAP_HOME/zap.sh" -cmd -silent -autorun "$PWD/security/zap.yaml" || status=$?
else
  docker run --rm --network host \
    -e ZAP_TARGET -e ZAP_AUTH_HEADER -e ZAP_AUTH_HEADER_VALUE \
    -e ZAP_REPORT_DIR=/zap/report \
    -v "$PWD/security:/zap/plan:ro" -v "$REPORT:/zap/report" \
    ghcr.io/zaproxy/zaproxy:2.17.1 \
    zap.sh -cmd -silent -autorun /zap/plan/zap.yaml || status=$?
fi
node scripts/zap-prepare.mjs --check "$SESSION"
exit "$status"
