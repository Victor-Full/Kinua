FROM postgres:17-alpine
RUN apk add --no-cache restic ca-certificates
COPY ops/backup.sh /usr/local/bin/kinua-backup
COPY ops/restore-drill.sh /usr/local/bin/kinua-restore-drill
RUN chmod 0555 /usr/local/bin/kinua-backup /usr/local/bin/kinua-restore-drill
# Duas horas além do intervalo sem cópia: o container aparece como "unhealthy".
HEALTHCHECK --interval=10m --start-period=30m --retries=1 CMD \
  [ $(($(date +%s) - $(cat "${STATE_DIR:-/var/lib/kinua-backup}/last-success"))) -lt $((${BACKUP_EVERY_HOURS:-24} * 3600 + 7200)) ]
ENTRYPOINT ["kinua-backup"]
CMD ["--forever"]
