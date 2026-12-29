# Instalação e publicação

O servidor das clínicas ainda não foi escolhido. O sistema roda inteiro com Docker Compose, em qualquer
servidor Linux ou no computador de desenvolvimento.

| Serviço | Imagem | Função |
|---|---|---|
| `db` | `postgres:17` | Banco |
| `backend` | `infra/backend.Dockerfile` | API |
| `worker` | a mesma do backend | Processa os vídeos e envia os e-mails (`python -m app.jobs`) |
| `correio` | `mailpit` | Caixa de teste de e-mail, só no desenvolvimento. Perfil `correio` |
| `frontend` | `infra/frontend.Dockerfile` | Telas e passagem para a API |
| `vigia` | a mesma do backend | Confere tudo a cada minuto e avisa por e-mail. Perfil `vigia` |
| `entrada` | `infra/entrada/` | HTTPS e limites. Só no perfil `entrada` |

Só o frontend, ou a porta de entrada, fica exposto. Banco, API e processador ficam na rede interna.

## Rodar no computador

```sh
cp .env.example .env       # defina POSTGRES_PASSWORD
docker compose up -d --build
docker compose exec backend python -m alembic upgrade head     # cria ou atualiza as tabelas
docker compose exec backend python -m app.seed --platform-admin --email voce@exemplo.com   # só na primeira vez
```

Abra `http://localhost:3000`. Para trabalhar nas telas com mudança ao vivo, veja o
[`GUIA-VISUAL.md`](frontend/GUIA-VISUAL.md).

Depois de atualizar o código, repita os dois primeiros comandos `docker compose`. **Não** use `down -v`: apaga o banco e os arquivos.

## Configuração de produção

```env
ENVIRONMENT=production       # exige PostgreSQL, HTTPS e cookies seguros
APP_MODE=production
SECURE_COOKIES=true
SECRETS_KEY=                 # obrigatória, ver "Chave da segunda etapa"
ALLOWED_ORIGINS=https://SEU-ENDERECO
ALLOW_DEMO_SEED=false
STORAGE_BACKEND=s3           # ou local, com o volume incluído no backup
CATALOGO=                    # vazio nas clínicas
HSTS_MAX_AGE=                # vazio até o certificado ser confiável em todos os aparelhos; depois, 31536000
```

### Chave da segunda etapa

`SECRETS_KEY` cifra os segredos da verificação em duas etapas. Produção não sobe sem ela:

```sh
openssl rand -base64 32      # uma vez só; vai para o .env do servidor
```

Trocar ou perder a chave obriga todos a ligar a verificação de novo. Guarde uma cópia fora do servidor, junto com `RESTIC_PASSWORD`.

### Duas contas no banco

Em produção, o sistema não deve conhecer a senha do dono das tabelas. Depois da primeira migração, crie um login só para ele:

```sql
CREATE ROLE kinua_sistema LOGIN PASSWORD '...';
GRANT kinua_app TO kinua_sistema;
```

- `DATABASE_URL`: o login novo. É a única que o backend e o processador recebem no dia a dia.
- `OWNER_DATABASE_URL`: o dono das tabelas. Só para `alembic`, `app.seed`, `app.demo_seed` e `app.release_two_factor`, passado no
  próprio comando (`docker compose exec -e OWNER_DATABASE_URL=... backend ...`). Não deixe no `.env` do servidor.

O dono precisa poder criar papéis (`CREATEROLE`). No computador de desenvolvimento uma conta só basta: o
sistema troca para o papel `kinua_app` ao conectar.

A lista completa está em `.env.example`. Com HSTS ligado, o navegador recusa certificado inválido sem
opção de continuar: ligar antes da hora tranca a clínica para fora. Segredos nunca vão para o repositório.

### E-mail

No desenvolvimento, com os valores do `.env.example`, toda mensagem cai na caixa de teste em `http://localhost:8025` e nada
vai para a internet. No servidor:

```env
COMPOSE_PROFILES=entrada,vigia,backup    # sem "correio"
SMTP_HOST=                   # do serviço contratado; vazio: as mensagens ficam na fila
SMTP_PORT=587
SMTP_SECURITY=starttls       # ou tls, na porta 465. Produção recusa none
SMTP_USER=
SMTP_PASSWORD=
MAIL_FROM=KINUA <nao-responda@SEU-DOMINIO>
```

- Os links usam o primeiro endereço de `ALLOWED_ORIGINS`.
- O domínio precisa dos registros SPF, DKIM e DMARC, senão a mensagem cai no spam.
- Falha de envio é repetida por cerca de um dia, com espera cada vez maior, e aparece em `docker compose logs worker`, sem o
  endereço da pessoa.

## Aguentar mais gente

Tudo começa com uma cópia, o mais barato. Para crescer, mude o `.env` e rode `docker compose up -d`:

| Variável | O que aumenta | Referência |
|---|---|---|
| `BACKEND_COPIES` | Pessoas usando juntas | Uma por núcleo livre, cerca de 140 MB de memória cada |
| `WORKER_COPIES` | Vídeos analisados ao mesmo tempo | Cerca de um núcleo cada |

- As cópias dividem os pedidos. Se uma cai, as outras continuam e ela volta sozinha.
- `BACKEND_COPIES` × `DB_CONNECTIONS` precisa ficar abaixo de 85: o PostgreSQL aceita 100 conexões, e os
  processadores, a migração e o backup também usam. Com 5 cópias, use `DB_CONNECTIONS=15`; com 8, `10`.
- Mais de um servidor exige `STORAGE_BACKEND=s3` (com disco local, um servidor não vê os arquivos do outro) e um
  balanceador na frente. Só vale a pena depois de esgotar um servidor maior.

## Porta de entrada na internet

O front não deve ficar exposto direto. `infra/entrada/` tem um nginx que faz HTTPS, limita pedidos e
senhas por endereço, limita o tamanho dos envios, desliga conexões lentas e ignora quem procura o
servidor pelo número.

```sh
# .env: KINUA_HOST=app.exemplo.com.br, ENTRADA_CERTS=<pasta com fullchain.pem e privkey.pem>,
# ENVIRONMENT=production, APP_MODE=production, SECURE_COOKIES=true, ALLOWED_ORIGINS=https://app.exemplo.com.br
docker compose --profile entrada up -d
```

- O container roda sem root: `privkey.pem` precisa ser legível pelo uid 101.
- No firewall do servidor, abrir só 80 e 443.
- Se o servidor escolhido não usar esta porta de entrada, o limite de pedidos por endereço precisa existir em outro lugar.
- Ataque de volume (DDoS) enche o link antes de chegar no nginx. Para isso é preciso um serviço na
  frente, como o Cloudflare. Com ele, liberar 80/443 só para os endereços do Cloudflare e configurar
  `set_real_ip_from`/`real_ip_header`, senão o limite conta todos os visitantes como um só.

Teste: `node infra/entrada/testar.mjs <porta http> <porta https> <fullchain.pem>` (roda no CI em `security.yml`).

## Publicar uma versão

Com o PR na `main` e todas as verificações verdes, no servidor:

```sh
ops/atualizar.sh
```

O comando, nesta ordem:

1. confere o disco, o `.env` e se ninguém mudou arquivo do sistema à mão;
2. baixa e monta a versão nova, com a atual no ar;
3. espera o vídeo em andamento terminar e faz uma cópia de segurança;
4. atualiza o banco: a mudança entra inteira ou não entra;
5. sobe a versão e confere tela, API, banco e processador.

Se falhar até o passo 4, a versão de antes continua no ar. No passo 5, o comando para e diz se dá para voltar, o que só é possível
quando o banco não mudou. A tela fica fora por alguns segundos no passo 5: prefira um horário sem atendimento.

- **Serve também para a primeira instalação**, depois de clonar o repositório e preencher o `.env`.
- Para uma versão específica: `ops/atualizar.sh a1b2c3d`.
- Em produção, ele se recusa a atualizar sem o [backup](backup-recovery.md) ligado.
- Com [duas contas no banco](#duas-contas-no-banco), passe a do dono no próprio comando: `OWNER_DATABASE_URL=... ops/atualizar.sh`.
- Com o repositório privado, o servidor precisa de uma chave de leitura (*deploy key*), só deste repositório e sem permissão de escrita.
- Não use `downgrade` do banco com dados reais: o problema se corrige com uma versão nova.

## Verificações de saúde

| Endereço | O que diz |
|---|---|
| `/health/live` | A API está no ar |
| `/health/ready` e `/health` | A API alcança o banco. Falha até a primeira migração |
| `/version` | Versão publicada |

São endereços internos da API. O processador não tem endereço: ele marca um sinal de vida a cada
30 segundos, e `docker compose ps` mostra o `worker` como `unhealthy` depois de 5 minutos sem sinal da fila de vídeos ou de e-mails.

## Registros

`docker compose logs backend worker` mostra uma linha em JSON por acontecimento. Depois da partida, só há linha quando algo sai do normal
e a cada vídeo enviado: `video_accepted` (duração, quadros, tamanho), `video_refused` (motivo) e `video_queued`, ligados pelo mesmo `assessment`.

| Campo | O que diz |
|---|---|
| `time`, `level` | Quando (UTC) e a gravidade: `ERROR` pede atenção, `WARNING` é passageiro ou esperado |
| `event` | O que houve: `request_failed`, `video_failed`, `email_not_sent`, `database_unavailable`... |
| `code` | O código que a pessoa viu na tela, como `K7F3-92QA` |
| `error`, `at` | Tipo do erro e os lugares do código por onde passou |
| `route`, `assessment`, `media`, `job`, `email` | Qual rota, avaliação, arquivo, tarefa ou mensagem, sem dizer de quem |

```sh
docker compose logs backend worker | grep K7F3-92QA      # a pessoa informou um código
docker compose logs --since 24h backend worker | grep '"level": "ERROR"'
docker compose logs backend worker | grep '"video_'       # o caminho de cada vídeo, do envio à fila
```

- **Nome, e-mail, medida, texto digitado e a mensagem original do erro nunca são gravados**: ela costuma trazer o valor que falhou.
  Código novo usa `event` e `failure`, de `app/core/log.py`, e nunca `print`.
- Cada serviço guarda até 50 MB, compactados. O mais antigo sai sozinho.
- Erro que acontece só no navegador ainda não chega aqui.

## Vigia e avisos

O serviço `vigia` confere o sistema a cada minuto. Preencha no `.env` do servidor e ligue:

```env
ALERT_EMAILS=voce@exemplo.com,outra@exemplo.com   # pelo menos duas pessoas
ALERT_PING_URL=                                   # do serviço externo, abaixo
```

```sh
docker compose --profile vigia up -d --build
docker compose --profile vigia run --rm vigia python -m app.watch --test     # confere se o aviso chega
```

| Aviso | Quando |
|---|---|
| Sistema fora do ar | Tela, API ou banco sem resposta por 3 minutos |
| Endereço do site com problema | Porta de entrada sem resposta por 3 minutos, ou certificado com 14 dias ou menos |
| Processador parado | Fila de vídeos ou de e-mails sem sinal por 5 minutos |
| Vídeos acumulados | Vídeo esperando há mais de 30 minutos |
| E-mails sem sair | Mensagem parada há mais de 1 hora |
| Muitos erros | 10 em 10 minutos |
| Disco enchendo | 80% em uso |
| Backup atrasado | 2 horas além do intervalo sem cópia, se o backup estiver ligado |
| Restauração de teste falhando | 35 dias sem uma que desse certo |

- Um aviso quando começa, um lembrete por dia e um quando resolve. Cada um diz por onde começar, com link para o
  [passo a passo](avisos.md), sem dado de paciente.
- Os avisos não passam pela fila de e-mails: ela depende do banco e do processador, que podem ser o problema.
- **Servidor inteiro fora do ar:** quem está desligado não avisa. Crie uma verificação em um serviço como o
  [Healthchecks.io](https://healthchecks.io), com período de 5 minutos e tolerância de 5, e cole o endereço em `ALERT_PING_URL`. O
  vigia manda um sinal vazio; se ele parar, o serviço avisa. Isso cobre também o e-mail do KINUA com defeito.
- Os limites ficam em `backend/app/watch.py`.

## Falta

Escolha do servidor e [backup em outro local](backup-recovery.md).
A implantação antiga está em [`historico/implantacao-railway-2026-09.md`](historico/implantacao-railway-2026-09.md).
