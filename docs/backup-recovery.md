# Backup e recuperação

> **Situação em 22/12/2026:** os scripts do banco existem e são testados no CI. **Fotos e vídeos ainda não têm
> cópia de segurança**, e falta definir o segundo local. Nenhuma clínica deve usar o sistema antes disso.

Uma recuperação completa precisa de **banco e arquivos**. Um sem o outro não reabre as avaliações.

## Backup do banco

`ops/postgres-backup.sh`, na imagem `infra/postgres-ops.Dockerfile`. O script:

1. gera o `pg_dump` em formato próprio para restauração parcial;
2. confere a estrutura com `pg_restore --list`, o número de tabelas e a versão do Alembic;
3. calcula o SHA-256;
4. envia cópia, SHA-256 e resumo para um armazenamento S3 e confere o tamanho.

```env
BACKUP_DATABASE_URL=...        # o dono das tabelas; com o login do sistema a cópia falha
BACKUP_PREFIX=backups/postgres
BACKUP_KEEP_COUNT=30
BACKUP_PRUNE_ENABLED=false     # só ligar depois de aprovar por quanto tempo guardar
S3_ENDPOINT_URL=...
S3_REGION=...
S3_BUCKET=...                  # outro local, com senha própria; não o das fotos e vídeos
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

## Teste de restauração

`ops/postgres-restore-drill.sh` **apaga e recria** o banco de destino. Ele só roda com
`RESTORE_DRILL_CONFIRM=KINUA_DISPOSABLE_ONLY` e recusa se origem e destino forem iguais.

1. Prepare um PostgreSQL descartável e aponte `RESTORE_DATABASE_URL` para ele.
2. Rode o script. Ele confere o SHA-256, restaura e verifica versão e tabelas essenciais.
3. Procure `KINUA_RESTORE_DRILL overall=PASS`.
4. Para usar o banco restaurado, rode `python -m alembic upgrade head` nele: a cópia não traz as permissões do sistema, e esse comando as refaz.
5. Anote a data abaixo e descarte o banco.

| Data | Estrutura | Resultado |
|---|---|---|
| 22/12/2026 | `a91809260001` | Cópia e restauração com `pg_dump` e `pg_restore` em ambiente local, 3,9 GB fictícios: 16 s e 24 s, tabelas principais idênticas. O envio ao S3 não fez parte |
| 16/09/2026 | `9e1609260000` | Script completo aprovado no Railway |

## A definir antes da entrega

- Segundo local, para banco e arquivos.
- Quanto se aceita perder (hoje seria até um dia) e em quanto tempo o sistema precisa voltar.
- Por quanto tempo guardar as cópias.
- Quem recebe o aviso de falha.

Sugestão: teste de restauração a cada três meses e antes de toda mudança grande no banco.

## Segurança

- A cópia tem os mesmos dados sensíveis do banco: mesma proteção.
- Credencial de backup separada e com o menor acesso possível.
- Nunca registrar senha, URL com credencial ou segredo.

A operação antiga está em [`historico/backup-railway-2026-09.md`](historico/backup-railway-2026-09.md).
