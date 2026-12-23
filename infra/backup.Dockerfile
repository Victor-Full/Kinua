FROM postgres:17-alpine
RUN apk add --no-cache restic ca-certificates
COPY ops/backup.sh /usr/local/bin/kinua-backup
COPY ops/restore-drill.sh /usr/local/bin/kinua-restore-drill
RUN chmod 0555 /usr/local/bin/kinua-backup /usr/local/bin/kinua-restore-drill
# Sem cópia nas últimas 26 horas, o container aparece como "unhealthy".
HEALTHCHECK --interval=10m --start-period=30m --retries=1 CMD \
  [ $(($(date +%s) - $(cat "${STATE_DIR:-/var/lib/kinua-backup}/last-success"))) -lt 93600 ]
ENTRYPOINT ["kinua-backup"]
CMD ["--daily"]
