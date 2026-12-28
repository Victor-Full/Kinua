# O que fazer em cada aviso

Os comandos rodam no servidor, na pasta do KINUA. Nenhum deles apaga dados. **Nunca use `docker compose down -v`: apaga o banco e os arquivos.**

Dois comandos resolvem a maior parte das dúvidas:

```sh
docker compose ps -a                          # o que está no ar, parado ou "unhealthy"
docker compose logs --tail 80 backend worker  # as últimas mensagens; veja o campo "event"
```

Reiniciar um serviço é seguro: `docker compose restart backend`. Vale para `worker`, `frontend`, `entrada` e `db`.

Se o aviso chegou logo depois de uma atualização, comece por ela: `ops/atualizar.sh` diz se dá para voltar à versão de antes.

## Sistema fora do ar

Ninguém consegue trabalhar. É o mais urgente.

1. `docker compose ps -a`: ache o serviço que não está `running` e `healthy`.
2. Leia o motivo: `docker compose logs --tail 80 SERVIÇO`.
3. Suba de novo: `docker compose up -d`.
4. Se for o `db`, veja antes se o disco encheu: `df -h`. Disco cheio derruba o banco; siga [Disco enchendo](#disco-enchendo).
5. Avise as clínicas se passar de 15 minutos. O que já foi salvo continua salvo.

## Endereço do site com problema

O sistema funciona por dentro, mas o endereço não abre ou o certificado está vencendo.

1. `docker compose logs --tail 50 entrada`.
2. Certificado: renove, copie `fullchain.pem` e `privkey.pem` para a pasta de `ENTRADA_CERTS` e rode `docker compose restart entrada`.
3. Endereço não abre só fora do servidor: confira o domínio e as portas 80 e 443 no painel do servidor.

## Processador parado

Vídeos e e-mails ficam na fila. Fotos e o restante funcionam.

1. `docker compose restart worker`. Ele termina antes o vídeo em andamento, por até 5 minutos.
2. Se parar de novo: `docker compose logs --tail 80 worker`. `video_process_died` com `-9` é falta de memória no servidor.

## Vídeos acumulados

A fila anda mais devagar do que os vídeos chegam, ou um vídeo travou a vez.

1. `docker compose logs --tail 80 worker`: veja se os vídeos terminam ou falham.
2. Se terminam, é volume. Com núcleo e memória livres, aumente `WORKER_COPIES` no `.env` e rode `docker compose up -d`.
3. Se falham, siga o código do erro como em [Muitos erros](#muitos-erros).

## E-mails sem sair

Convites e links de senha não chegam. As mensagens são tentadas de novo por cerca de um dia.

1. `docker compose logs worker | grep email_`.
2. Entre no painel do serviço de e-mail: senha trocada, limite do plano ou domínio sem verificação são as causas comuns.
3. Mudou o `.env`? `docker compose up -d`.

## Muitos erros

Algo quebrou para várias pessoas, ou para uma só várias vezes.

1. `docker compose logs --since 30m backend worker | grep '"level": "ERROR"'`.
2. Veja se `error` e `at` se repetem: é o tipo do erro e o lugar no código. `code` é o número que a pessoa viu na tela.
3. Abra uma tarefa com essas linhas. Elas não têm dado de paciente.

## Disco enchendo

Com o disco cheio, o banco para. Resolva no mesmo dia.

1. `df -h` e `docker system df` mostram o que ocupa espaço.
2. Libere o que o Docker não usa mais: `docker builder prune` e `docker image prune`. **Não** use `docker volume prune` nem `docker system prune --volumes`.
3. Se o espaço for das fotos e vídeos, aumente o disco no painel do servidor ou passe os arquivos para `STORAGE_BACKEND=s3`.

## Backup atrasado

O sistema funciona, mas uma perda agora custaria mais trabalho do que o combinado.

1. `docker compose logs --tail 50 backup`.
2. As causas comuns são chave trocada ou vencida, conta sem saldo e provedor fora do ar.
3. Tente na hora: `docker compose exec backup kinua-backup`. Procure `PASS`.

## Restauração de teste falhando

As cópias existem, mas a última tentativa de abrir uma delas não deu certo. Trate como se não houvesse cópia.

1. `docker compose exec backup kinua-restore-drill --monthly` e leia o motivo.
2. "sem espaço" ou "pouco espaço": libere disco e repita.
3. Foto ou vídeo ausente ou diferente: o arquivo original pode ter estragado. Não apague cópia nenhuma e procure o arquivo em uma cópia
   mais antiga, com os comandos de [`backup-recovery.md`](backup-recovery.md).

## Servidor sem sinal

Este aviso vem do serviço externo, e não do KINUA: o servidor inteiro, a internet dele ou o próprio vigia parou.

1. Abra o site. Se abrir, `docker compose up -d vigia` e `docker compose logs --tail 50 vigia`.
2. Se não abrir, entre no painel do servidor, veja se ele está ligado e reinicie. Os serviços voltam sozinhos.
3. Se o servidor não volta, siga "recuperar em um servidor novo" em [`backup-recovery.md`](backup-recovery.md).

## Suspeita de invasão ou vazamento

1. Tire do ar: `docker compose stop entrada`. **Não** apague nada: os registros são a prova.
2. Guarde os registros: `docker compose logs --no-color > registros.txt`.
3. Troque as senhas e chaves do `.env`, a do provedor e a do GitHub.
4. Fale com o advogado no mesmo dia: a LGPD tem prazo curto para avisar a ANPD e os pacientes quando houver risco para eles.
