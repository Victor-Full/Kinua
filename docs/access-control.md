# Controle de acesso e administração comercial — KINUA 2.3.0

## Papéis

- `platform_admin`: administração global/comercial. Não ganha acesso a prontuários por ser global.
- `admin`: administração da própria clínica e operação clínica.
- `physiotherapist`: operação clínica no tenant autorizado.

`platform_admin` só acessa rotas globais/auth apropriadas; o backend bloqueia o uso de privilégios globais para atravessar o domínio clínico.

## Uma pessoa, várias clínicas

- `users` é a pessoa: um e-mail, uma senha. `clinic_members` é o vínculo com cada clínica, com perfil, prazos e suspensão próprios.
- Quem tem uma clínica entra direto. Quem tem mais de uma, ou um convite, escolhe ao entrar. Antes da escolha, nenhuma rota clínica abre (409).
- Cadastrar é sempre convidar, por e-mail. Ninguém escolhe nem conhece a senha de outra pessoa.
- Quem ainda não tem conta recebe um link de 72 horas, que funciona uma vez, e cria a própria senha. Quem já tem conta não recebe
  link: entra com a senha que usa e aceita ou recusa.
- A resposta do cadastro é a mesma nos dois casos, e a clínica não vê o nome da pessoa até ela aceitar.
- O convite pode ser reenviado (espera de 2 minutos, e o link anterior deixa de valer) ou retirado. Cada clínica envia até 50 por dia.
- Senha: de 12 a 128 caracteres, sem exigir símbolo. O sistema recusa a que contém o e-mail ou "kinua" e a que já apareceu em
  vazamentos, pela lista pública Pwned Passwords. Só os 5 primeiros caracteres do hash saem do servidor. Lista fora do ar não impede o cadastro.
- Suspender alguém fecha só as sessões daquela clínica. O convite ocupa uma vaga do plano.
- Conta de demonstração não entra em clínica real, nem o contrário.
- Em `/admin/users` e `/platform/users`, `id` é o do vínculo, não o da pessoa.

## Senha esquecida e troca

- `/senha` responde sempre a mesma coisa, exista ou não a conta. O link vale 30 minutos, uma vez, e funciona com a conta bloqueada
  por senhas erradas. Até 3 pedidos por hora para cada e-mail.
- A senha nova encerra todas as sessões. Na troca com a senha atual, em Configurações, só o aparelho em uso continua.
- A pessoa recebe um aviso por e-mail, e cada clínica dela registra a troca na auditoria.
- Ninguém recupera a senha de outra pessoa, nem o administrador. A senha da demonstração não muda por aqui.

## Verificação em duas etapas

- Obrigatória para todos, menos na demonstração. Quem ainda não tem liga no primeiro login, lendo um QR code.
- A senha sozinha abre uma sessão de 15 minutos que só serve para o código. Todas as outras rotas respondem 403. Um teste percorre
  todas elas (`tests/test_two_factor.py`): rota nova já nasce coberta.
- O código do aplicativo muda a cada 30 segundos e vale uma vez. São 5 tentativas a cada 15 minutos por pessoa, contando os logins
  repetidos.
- São 10 códigos de reserva, de um uso. O banco guarda só o hash, e a pessoa recebe um e-mail quando um é usado.
- Trocar de celular ou gerar códigos novos pede o código atual. Ligar em um celular encerra as outras sessões.
- Celular e códigos perdidos: só a plataforma libera, depois de confirmar a identidade por telefone ou pessoalmente. A senha
  antiga também deixa de valer e a pessoa recomeça pelo e-mail, para quem roubou a senha não aproveitar a liberação. O
  administrador da clínica não faz isso, porque o login vale em todas as clínicas da pessoa.
- A própria equipe da plataforma é liberada por outra conta da plataforma ou, se for a única, no servidor:
  `python -m app.release_two_factor --email ...`.

## Sessões

- senha Argon2;
- sessão aleatória com token opaco;
- apenas SHA-256 do token é persistido;
- cookie HttpOnly e SameSite Strict. Com HTTPS, é Secure e se chama `__Host-kinua`: o navegador recusa um igual plantado por outro endereço;
- encerra depois de 2 horas sem uso (`SESSION_IDLE_MINUTES`) e, com uso ou não, em 12 horas (`SESSION_HOURS`);
- uso é o que a pessoa faz: tocar, clicar, digitar ou rolar (`useKeepSession`). As leituras automáticas da tela não contam;
- cinco minutos antes, a tela avisa. Por falta de uso, um clique continua; no limite total, a pessoa salva e entra de novo;
- em Configurações, a pessoa vê os aparelhos conectados e desconecta um ou todos os outros. Guarda só navegador e sistema, sem endereço de internet;
- logout remove a sessão;
- suspensão/revogação administrativa elimina sessões afetadas conforme a ação.

Cinco tentativas inválidas na janela de 15 minutos geram bloqueio temporário. A resposta de credencial inválida é genérica.

## Política de acesso

`backend/app/core/access.py` é a fonte de decisão para login e requisições autenticadas.

Códigos atuais incluem:

- `two_factor_code` e `two_factor_setup` (falta a segunda etapa)
- `account_disabled`
- `user_access_expired`
- `clinic_suspended`
- `subscription_expired`
- `subscription_cancelled`
- `access_not_started`
- `invite_pending`
- `no_clinic`

### Herança e overrides

`ClinicMember.access_starts_at = NULL` significa herdar o início aplicável da clínica. `ClinicMember.access_expires_at = NULL` significa não impor um vencimento individual adicional.

Para planos comuns, o limite efetivo respeita clínica e usuário. Override individual restringe o usuário; não deve ampliar uma janela clínica já encerrada.

### Lifetime

Para `plan_code=lifetime`:

- a clínica não tem vencimento comercial (`access_expires_at = NULL`);
- uma data antiga/futura de início da clínica não deve transformar automaticamente um usuário novo sem override em `access_not_started`;
- um **início individual explícito** ainda pode bloquear aquele usuário até a data;
- usuário inativo e clínica suspensa continuam bloqueando normalmente.

Essa semântica foi adicionada/corrigida na migration `9e1609260000` e nos testes de acesso.

## UTC

Datas persistidas são timezone-aware e normalizadas em UTC. O browser não é fonte de verdade para “começar agora”. Campo vazio no formulário envia `null`, não uma data automática futura. Inputs `datetime-local` explícitos são convertidos uma vez para UTC, evitando deslocamento duplo.

## Planos

`trial`, `monthly`, `quarterly`, `annual`, `custom`, `lifetime`.

O plano é metadado comercial; estado/datas são aplicados pelo backend. Ainda não há gateway, webhook de cobrança nem renovação automática.

## Limite de usuários

`max_users` limita contas ativas. Reduzir o limite não apaga usuários existentes. Nova ativação/cadastro ativo é recusado quando a capacidade é atingida.

## Bootstrap

Primeiro administrador global:

```sh
cd backend
python -m alembic upgrade head
python -m app.seed --platform-admin --email seu-email@dominio.com
```

Senha mínima: 12 caracteres. `BOOTSTRAP_PASSWORD` pode ser usado temporariamente em automação segura e deve ser removido depois. Conta existente não é promovida silenciosamente.

## Demo

A clínica demo é explicitamente marcada e isolada. Em produção `ALLOW_DEMO_SEED=false`. `DEMO_PASSWORD` vazia no runtime não altera a senha já persistida de uma conta demo existente.

## Pendências

- MFA;
- sessão renovada com o uso e aviso antes de encerrar;
- política de rotação/expiração de credenciais administrativas;
- SSO para clientes enterprise;
- paginação server-side das telas globais em alta escala;
- gateway financeiro/billing automático.
