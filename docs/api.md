# API — KINUA 2.3.0

Documentação interativa local: `http://127.0.0.1:8000/docs`. OpenAPI: `/openapi.json`. As duas só existem fora da produção, onde a API é consumida pelo frontend via `/api/*` e não precisa de domínio público.

Recursos clínicos exigem o cookie da sessão (`__Host-kinua` com HTTPS, `biometria_session` sem). Mutações exigem `X-Requested-With: Biometria` e Origin permitido quando presente.

Repetir um envio cuja resposta se perdeu não duplica nem gera conflito: `POST /patients` aceita um `id` (UUID) criado
pela tela, e a edição que chega de novo com o mesmo conteúdo recebe 200. Conteúdo diferente sobre versão antiga continua 409.

## Rotas

O contrato completo está em `frontend/engines/api/openapi.json`, gerado por `python backend/scripts/export_openapi.py`.
O navegador só alcança as rotas listadas em `frontend/engines/security/api-routes.mjs`: rota nova usada pelas telas entra lá.

### Sessão e sistema

| Método | Rota | Função |
|---|---|---|
| POST | `/auth/login` | confere a senha. Sem a segunda etapa, as outras rotas respondem 403 com `two_factor_code` ou `two_factor_setup` |
| GET | `/auth/me` | pessoa, clínica em uso, clínicas que pode abrir, convites e, nos últimos 5 minutos, o aviso de fim da sessão |
| POST | `/auth/clinic` | escolhe a clínica em uso |
| POST | `/auth/invite` | aceita ou recusa o convite de uma clínica |
| POST | `/auth/logout` | encerra a sessão |
| POST | `/auth/activate/check` | de quem é o convite do link, sem gastar o link |
| POST | `/auth/activate` | cria a senha e aceita o convite. O link vale 72 horas, uma vez |
| POST | `/auth/password/forgot` | pede o link de senha nova. A resposta é sempre a mesma |
| POST | `/auth/password/reset/check` | de quem é o link de senha nova, sem gastar o link |
| POST | `/auth/password/reset` | cria a senha nova e encerra todas as sessões. O link vale 30 minutos, uma vez |
| POST | `/auth/password` | troca a senha, com a atual, e encerra as outras sessões |
| POST | `/auth/session/keep` | a pessoa está usando: reinicia a contagem sem uso |
| GET | `/auth/sessions` | aparelhos conectados da própria pessoa |
| POST | `/auth/sessions/{id}/close` | desconecta um aparelho |
| POST | `/auth/sessions/close-others` | desconecta todos, menos o que está em uso |
| GET | `/auth/two-factor` | se a verificação está ligada e quantos códigos de reserva restam |
| POST | `/auth/two-factor` | segunda etapa do login: código do aplicativo ou de reserva |
| POST | `/auth/two-factor/setup` | segredo e QR code para um celular. Quem já usa envia o código atual |
| POST | `/auth/two-factor/enable` | confirma o primeiro código, liga e devolve os códigos de reserva, uma vez só |
| POST | `/auth/two-factor/codes` | troca os códigos de reserva, com o código atual |
| GET | `/health`, `/health/ready` | API e banco |
| GET | `/health/live` | só a API |
| GET | `/version` | versão publicada |

### Pacientes e avaliações

| Método | Rota | Função |
|---|---|---|
| GET | `/dashboard` | números da tela Início |
| POST | `/patients/search` | lista em páginas, com total. A busca ignora acento e maiúscula; `archived` traz só os arquivados. POST para o nome não aparecer no endereço |
| POST | `/patients` | cadastro |
| GET, PATCH | `/patients/{id}` | ficha e edição, com `expected_revision` |
| POST | `/patients/{id}/archive` | arquiva ou reativa (`archived`). Só o administrador da clínica |
| GET | `/patients/{id}/assessments` | histórico |
| GET | `/patients/{id}/rom` | evolução da amplitude |
| POST | `/assessments` | cria avaliação |
| GET, PATCH | `/assessments/{id}` | avaliação, notas e conclusão |
| GET | `/assessments/{id}/report` | laudo em PDF |
| GET | `/comparisons?a=&b=` | compara duas análises compatíveis, pelo id da análise |

### Mídia, análise e revisão

| Método | Rota | Função |
|---|---|---|
| POST | `/assessments/{id}/media` | envia foto e vista |
| POST | `/assessments/{id}/videos` | envia vídeo e vista |
| GET | `/media/{id}` | foto ou vídeo, com login |
| POST | `/assessments/{id}/analyze` | pontos da foto para análise |
| GET, POST | `/assessments/{id}/jobs` | andamento e envio para a fila |
| POST | `/jobs/{id}/cancel` | cancela o processamento |
| GET | `/analyses/{id}/series` | série completa do movimento |
| POST | `/findings/{id}/review` | decisão do profissional |
| GET | `/settings/rules` | regras configuradas |

### Protocolos e ROM

| Método | Rota | Função |
|---|---|---|
| GET | `/protocols` | catálogo |
| GET | `/protocols/pending` | roteiros em andamento |
| POST | `/assessment-protocols` | inicia um roteiro |
| GET | `/assessment-protocols/{avaliação}` | roteiro e etapas |
| PATCH | `/assessment-protocols/{avaliação}/steps/{etapa}` | salva a etapa, com `revision` |
| POST | `/assessment-protocols/{avaliação}/steps/{etapa}/capture` | abre a captura da etapa |
| POST | `/assessment-protocols/{avaliação}/complete` | conclui o roteiro |
| GET | `/rom/movements` | movimentos disponíveis |
| POST | `/rom/assessments` | cria avaliação de ROM |
| POST | `/rom/preview` | ângulo da prévia |

### Administração

| Método | Rota | Função |
|---|---|---|
| GET, POST | `/admin/users` | equipe da clínica. O cadastro é sempre um convite por e-mail, com a mesma resposta para quem já tem conta |
| POST | `/admin/users/{id}/invite` | reenvia o convite. O link anterior deixa de valer |
| POST | `/admin/users/{id}/invite/cancel` | retira o convite |
| PATCH | `/admin/users/{id}` | situação, perfil e prazos |
| GET | `/admin/audit` | auditoria da clínica |
| GET | `/platform/dashboard` | números da plataforma |
| GET, POST | `/platform/clinics` | clínicas |
| GET, PATCH | `/platform/clinics/{id}` | detalhe, plano e prazos |
| POST | `/platform/clinics/{id}/extend` | estende o prazo |
| GET, POST | `/platform/users` | usuários de todas as clínicas |
| PATCH | `/platform/users/{id}` | situação, perfil e prazos |
| POST | `/platform/users/{id}/two-factor/release` | celular perdido: desliga a verificação, anula a senha e envia o link para recomeçar |
| GET | `/platform/audit` | auditoria da plataforma |

## Mídia

Fotos: JPEG/PNG/WebP, limite padrão 20 MB e validação de conteúdo/dimensões.  
Vídeos: MP4/WebM/MOV (QuickTime), até 100 MiB e 60 s, desde que assinatura/conteúdo/decoder sejam aceitos. A extensão sozinha não concede confiança.

MOV foi adicionado para compatibilidade com arquivos de biblioteca iOS. HEVC/H.265 continua dependente da capacidade do decoder e precisa de teste em dispositivos reais.

## Análise estática

Contrato inclui `media_id`, provider/versão, 33 landmarks canônicos, timestamp e confirmações de câmera/vista. Medidas prontas enviadas pelo cliente não são aceitas como fonte de verdade. Mídia/análise ficam vinculadas ao tenant.

## Vídeo

Jobs têm estados `pending`, `running`, `succeeded`, `failed`, `cancelled`. `run_token` identifica cada tentativa e impede que um worker/tentativa antiga publique resultado após cancelamento/retry.

## Protocolos e ROM

Rotas de protocolos e ROM reutilizam autenticação/tenant, mídia, jobs, análise, revisão e relatórios. Consulte `protocols.md` e `rom.md` para fórmulas/contratos detalhados.

## Administração e acesso

`User` possui `access_starts_at` e `access_expires_at` opcionais. `NULL` é ausência de override individual. Timestamps enviados devem ser timezone-aware. O frontend converte `datetime-local` explícito para UTC e envia `null` em campo vazio.

Planos incluem `trial`, `monthly`, `quarterly`, `annual`, `custom`, `lifetime`. Lifetime não deve expirar por datas comerciais herdadas; início individual explícito continua aplicável.

## Status HTTP relevantes

- `401`: sessão ausente/inválida/expirada;
- `403`: permissão, origem ou política de acesso comercial;
- `404`: recurso não visível ao tenant (inclusive cross-tenant);
- `409`: conflito/estado imutável/concorrência;
- `413`: payload acima do limite;
- `422`: validação;
- `429`: excesso de tentativas de login;
- `500`: falha inesperada. A mensagem traz um código que também está nos registros do servidor (ver `deployment.md`).
- `503`: muitos acessos ou registro em uso. Tentar de novo em instantes.

## Concorrência

Edição de paciente usa `expected_revision`; notas/conclusão usam valores esperados. Etapas de protocolo possuem revisão. Divergência retorna 409 e preserva o estado persistido.
