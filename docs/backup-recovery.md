# Backup e recuperação

> **Situação em 23/12/2026:** cópia e restauração prontas e testadas, inclusive no CI. **Falta escolher onde guardar**
> (outro provedor) e quais e-mails recebem os avisos. Nenhuma clínica deve usar o sistema antes disso.

Uma recuperação completa precisa de **banco e arquivos**. Um sem o outro não reabre as avaliações.

## Como funciona

O serviço `backup` do Compose faz uma cópia por dia, com [restic](https://restic.net):

1. copia o banco (`pg_dump`) e confere se a cópia abre;
2. copia as fotos e os vídeos;
3. **criptografa antes de enviar**: quem guarda as cópias não consegue ler;
4. envia só o que mudou desde a última;
5. lê de volta uma parte sorteada, para achar defeito cedo.

Medido com 3,8 GB fictícios: 38 s e 553 MB na primeira cópia; 9 MB na seguinte.

## Ligar

No `.env` do servidor:

```env
RESTIC_REPOSITORY=s3:https://endereco/balde   # em OUTRO provedor, com conta própria
RESTIC_PASSWORD=...                           # openssl rand -base64 32
BACKUP_S3_ACCESS_KEY_ID=...
BACKUP_S3_SECRET_ACCESS_KEY=...
BACKUP_HOUR=6                                 # UTC: 3h da manhã em Brasília
BACKUP_KEEP=                                  # vazio nunca apaga; ex.: --keep-daily 30 --keep-monthly 12
```

```sh
docker compose --profile backup up -d --build
docker compose logs backup            # procure PASS
docker compose exec backup kinua-backup   # uma cópia agora
```

- **Sem a senha, as cópias não abrem, e ninguém recupera.** Guarde `RESTIC_PASSWORD` também fora do servidor, com duas pessoas.
- **Guarde `SECRETS_KEY` no mesmo lugar.** Ela não vai na cópia. Sem ela, a plataforma precisa liberar a segunda etapa de cada pessoa.
- Ligue no provedor a proteção contra exclusão (versões ou bloqueio de objeto): protege de invasor que tente apagar as cópias.
- Sem cópia nas últimas 26 horas, `docker compose ps` mostra o serviço como `unhealthy`, e o vigia manda um e-mail (ver `deployment.md`).
- Com `STORAGE_BACKEND=s3`, as fotos e os vídeos não ficam no servidor e este serviço não os alcança. Se o
  servidor escolhido usar S3, a cópia entre provedores precisa ser definida junto.

## Teste de restauração

`kinua-restore-drill` restaura tudo em lugar descartável e confere o SHA-256 de **cada** foto e vídeo citado no banco.
Ele **apaga** o banco de destino: só roda com a confirmação e recusa se o destino for o banco em uso.

```sh
docker compose exec db createdb -U biometria restauracao
docker compose exec backup sh -c 'RESTORE_DRILL_CONFIRM=KINUA_DISPOSABLE_ONLY \
  RESTORE_DATABASE_URL="${BACKUP_DATABASE_URL%/*}/restauracao" kinua-restore-drill'
docker compose exec db dropdb -U biometria restauracao
```

Procure `PASS` e anote a data. Faça a cada três meses e antes de toda mudança grande no banco.

| Data | Estrutura | Resultado |
|---|---|---|
| 23/12/2026 | `b12230260004` | Banco e arquivos fictícios, em ambiente local: todos os arquivos conferidos. Arquivo estragado de propósito foi percebido. Envio ao S3 não fez parte |
| 22/12/2026 | `a91809260001` | Só o banco, 3,9 GB fictícios: 16 s para copiar e 24 s para restaurar |

## Recuperar de verdade

1. Servidor novo com o mesmo código, `.env` com a mesma `RESTIC_PASSWORD`, e só o banco no ar: `docker compose up -d db`.
2. Entre no serviço de cópia: `docker compose run --rm --entrypoint sh -v kinua_media:/novo backup`
   (confira o nome do volume com `docker volume ls`).
3. `restic restore latest --host kinua --tag banco --target /tmp/r` e
   `pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error -d "$BACKUP_DATABASE_URL" /tmp/r/kinua/banco.custom`.
4. `restic restore latest --host kinua --tag arquivos --target /novo/media` e `chown -R 10001:10001 /novo/media`.
5. Suba o resto e rode `python -m alembic upgrade head` no backend. A cópia não traz as permissões do sistema, e esse comando as refaz.

## A definir antes da entrega

- Onde guardar as cópias, em outro provedor.
- Quanto se aceita perder (hoje, até um dia) e em quanto tempo o sistema precisa voltar.
- Por quanto tempo guardar as cópias (`BACKUP_KEEP`).
- Quem recebe os avisos (`ALERT_EMAILS`).

A operação antiga está em [`historico/backup-railway-2026-09.md`](historico/backup-railway-2026-09.md).
