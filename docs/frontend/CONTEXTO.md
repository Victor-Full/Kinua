# Memória de contexto do KINUA

Arquivo vivo. **Atualizar ao fim de cada etapa** (o que foi feito, decisões, próximos passos).
Quem retomar o trabalho (pessoa ou agente) começa lendo este arquivo.

## Objetivo

Deixar o KINUA pronto, seguro, fácil de manter e testado para a entrega às clínicas
(prazo: fim de janeiro/2027). Ordem: frontend, banco de dados, segurança do backend e operação (feitos no código); depois, servidor e homologação.

- Tech lead: José Victor (GitHub `Victor-Full`). Repositório oficial: `Victor-Full/Kinua`
  (o `nauR1/KINUA` ficou obsoleto).
- Plano completo: doc "Kinua frontend: plano completo de qualidade, segurança e arquitetura".

## Regras fixas

1. **Pipeline de análise congelado.** Não alterar `frontend/vision/` (worker, provider, desenho),
   o modelo `pose_landmarker_lite` nem a versão de `@mediapipe/tasks-vision` (0.10.32).
   O Dependabot ignora esse pacote. No backend: `vision/`, `biomechanics/`, `rom.py`,
   `clinical/` e protocolos também são intocáveis.
2. Trabalhar em partes pequenas; cada parte só termina com typecheck, lint, unitários,
   build e E2E verdes. Só então segue para a próxima.
3. Teste primeiro, refatoração depois. Nunca desligar ou pular teste para ficar verde.
4. E2E só contra banco sintético descartável (`frontend/scripts/e2e-stack.sh`).
   Nunca apontar para dados reais.

## Decisões tomadas (21/12/2026)

| Decisão | Escolha |
|---|---|
| Dados do servidor | TanStack Query + Zod + tipos gerados do OpenAPI |
| Navegação | Rotas reais do App Router (URLs), no lugar de `section` em memória |
| Camada reutilizável | Pasta `engines/` ("motores"): tudo que é chamado em vários lugares, seguindo a lógica de componentização |
| Arquitetura | `app` → `features` → `shared` → `engines`; `engines` sem React |
| Navegadores alvo | Windows (Chrome e Firefox), Android (Chrome), iPad e iPhone (Safari) |
| Runtime | Node 24 LTS (suporte até 30/04/2028), versões exatas no package.json |
| SEO | Indexação continua bloqueada (intranet com dados de saúde); medimos performance e acessibilidade |
| Repositório | Público durante o desenvolvimento, pela cota de testes do GitHub. **Passa a privado na homologação.** Nunca commitar `.env` nem dados reais |
| Dados | Só fictícios até a homologação |
| Servidor | Escolha pausada pelo José |
| Bancos | Um PostgreSQL. Fotos e vídeos em arquivos privados, com cópia em outro local. NoSQL medido e descartado: sem ganho |

## Estado atual

**Fase 5: banco de dados (pedido do José em 22/12)**

- [x] 5.1 Varredura: tabelas, formas normais, índices, carga, concorrência, SQL injection, isolamento e restauração,
      com 218 mil pacientes e 654 mil avaliações fictícias.
- [x] 5.2 Documentação reorganizada: histórico em `docs/historico/`, novo `docs/banco-de-dados.md`.
- [x] 5.3 Plano de 7 etapas, no doc "KINUA: validação e plano do banco de dados". Aprovado pelo José em 22/12. Critérios: segurança
      primeiro, depois otimização e escala, com o menor custo. Decidido: um login pode ter várias clínicas (etapa 4).
- [x] 5.4 Etapa 1, não travar: fila de conexões (`core/database.py`), espera máxima, senhas erradas contadas de forma atômica
      (`core/attempts.py`) e caractere nulo recusado com 422.
- [x] 5.5 Demais etapas: 7 (várias cópias), 2 (índices), 3 (proteções e separação por clínica), 4 (login em várias clínicas e
      limpeza), 5 (pontos do vídeo) e 6 (backup e arquivar paciente). Como ficou: [`../banco-de-dados.md`](../banco-de-dados.md).
- [ ] Antes de paciente real: local da cópia externa do backup, quem recebe o aviso de falha, prazo de guarda do prontuário
      e as duas contas do banco no servidor ([`../deployment.md`](../deployment.md)).

**Fase 6: segurança do backend (plano aprovado pelo José em 28/12)**

- [x] 6.1 Base de e-mail: fila na mesma transação (`app/emails.py`), envio no `worker` e caixa de teste local.
- [x] 6.2 Convite por link: a pessoa cria a própria senha em `/convite`. Senha vazada ou óbvia é recusada (`app/core/passwords.py`).
- [x] 6.3 Recuperação (`/senha`) e troca de senha, com aviso por e-mail. Links de uso único em um lugar só (`app/account_links.py` e `useEmailLink`).
- [x] 6.4 Segunda etapa obrigatória (`app/two_factor.py`; telas em `features/account/` e `SecondStep`). No computador, `REQUIRE_TWO_FACTOR=false` dispensa.
- [x] 6.5 Sessão de 2 horas sem uso (decisão do José em 28/12) e 12 no total, aviso cinco minutos antes (`SessionEnding`) e aparelhos conectados (`Devices`).
- [x] 6.6 Respostas declaradas em `backend/app/responses.py`: campo fora da lista não sai do servidor. `tests/engines/openapi.test.ts` compara com os esquemas da tela.
- [ ] 6.7 Chave de acesso (passkey).

A 6.7 fica para depois da clínica piloto (escolha do José em 28/12).

**Fase 7: operação (plano aprovado pelo José em 28/12)**

- [x] 7.1 Registros em JSON, sem dado de ninguém, com o código que a pessoa vê na tela (`app/core/log.py` e `app/core/failures.py`).
- [x] 7.2 Sinal de vida do processador, no Docker e no banco (`app/core/pulse.py`). Mensagem com defeito não para o envio das outras.
- [x] 7.3 Vigia (`app/watch.py`): confere a cada minuto, avisa por e-mail e sinaliza a um serviço externo. Falta José dizer quem recebe.
- [x] 7.4 Backup com intervalo configurável, nova tentativa em uma hora e restauração de teste por mês (`ops/`). Falta abrir a conta onde ficam as cópias.
- [x] 7.5 Atualizar com um comando (`ops/atualizar.sh`) e guia de cada aviso (`docs/avisos.md`). O job `atualizar` do CI instala do zero e publica versões quebradas para conferir que ele para sem estragar nada.

**Alertas do GitHub (28/12)**

- [x] CodeQL: 5 alertas conferidos. Um apontava um ponto fraco real: `prepare-vision.mjs` aceitava o modelo sem o hash esperado (PR 44).
- [x] Dependabot ligado: Pillow 13.0.0 e pypdf 7.4.2, e a foto enviada só passa pelos leitores de JPEG, PNG e WebP (PR 51).
      Como tratar os próximos: [`../privacy-security.md`](../privacy-security.md).

**Em paralelo:** o UI/UX trabalha no visual e no manual guiado, com o [`GUIA-VISUAL.md`](GUIA-VISUAL.md).

**Fase 4 — fechamento (pedido do José em 21/12: daltonismo, usabilidade, testes novos e varredura antes do backend)**

- [x] 4.1 Trabalho não se perde e telas testadas (PR #21, na `main`):
  - Cadastro de paciente e observação da revisão entram no aviso de alteração não salva
    (`useUnsavedGuard`). Quem salva ou descarta sai com `useLeaveForm`, que não deixa o
    formulário no histórico.
  - Trocar de tela leva o foco ao conteúdo (`ClinicShell`), menos quando a pessoa digita na busca.
  - `tests/features/`: login, bloqueio, cadastro, revisão, usuários, clínicas e nova avaliação.
  - E2E novos: edição ao mesmo tempo, clínica alheia, rascunho de cadastro e foco.
- [x] 4.2 Daltonismo e usabilidade (PR #22):
  - Regra: **nenhuma informação só pela cor.** Avisos e selos têm ícone (`shared/ui/feedback.tsx`),
    a opção escolhida tem traço embaixo, o lado oposto do gráfico é tracejado e a região do mapa
    do corpo ganha um anel. `tests/features/color.test.tsx` confere.
  - `tests/app/color-vision.test.ts` simula protanopia, deuteranopia, tritanopia e acromatopsia
    sobre `tokens.css`, nos dois temas. Cor nova em texto, borda ou gráfico entra na lista `pairs`.
  - O esqueleto sobre a foto fica em `vision/` e não mudou.
  - Alto contraste do Windows (`forced-colors`), borda dos campos com 3:1, alvo de 44 px e letra
    de 16 px no toque (abaixo disso o iPhone dá zoom ao tocar no campo).
  - Auditoria, comparação e capturas não mostram mais códigos em inglês (`engines/domain/`).
  - Alto contraste no menu (`useContrast`, `data-contrast` no `<html>`): vale com os dois temas,
    fica lembrado no aparelho. Cores em `tokens.css`; o E2E exige nível AAA (7:1) em todas as telas.
  - Notebook de tela baixa: o menu aperta e rola. Antes, "Sair" ficava fora da tela.
- [x] 4.3 Varredura do código (PR #23):
  - CSS: 83 declarações repetidas e classes/variáveis sem uso removidas, sem mudar nenhuma tela.
  - Fonte em WOFF2: 54 KB em vez de 165 KB.
  - Botão da avaliação diz o paciente e a data ao leitor de tela, no lugar do código.
  - Foto e vídeo ainda não enviados seguram a saída da tela e podem ser descartados.
  - Histórico de ROM só diz "sem medidas" depois que a resposta chega.
- [x] 4.4 Testes novos e segurança (PR #23):
  - `tests/features/` cobre todas as telas; `features/` entrou no limite de 90% do CI.
  - OWASP ZAP conectado como administrador (`security/zap.yaml`, `scripts/zap-scan.sh`), toda
    segunda e em PR que mexe em API, cabeçalhos ou política. A varredura falha se rodar sem
    sessão: na primeira tentativa ela só via "não autorizado" e parecia limpa.
- [x] 4.5 Documentação (PR #23): `ARQUITETURA.md`, `ROTEIRO-APARELHOS.md`, README e tutorial.
- [ ] Rodar o roteiro nos aparelhos reais (depende do José; precisa de HTTPS).

**Fase 3 — segurança, desempenho, acessibilidade e navegadores**

- [x] 3.1 Segurança do navegador e falhas (PR #17, na `main`):
  - `proxy.ts` + `engines/security/csp.ts`: cada página sai com um nonce novo e só roda script
    deste servidor. Por isso as páginas são montadas a cada pedido (`connection()` no layout raiz).
    Tela nova não pode usar script embutido nem recurso de outro site.
  - `next.config.mjs`: COOP, CORP e a política do `pose-worker.js`, o único que compila
    WebAssembly. O Next não aplica esses cabeçalhos ao que vem da API: os da API ficam no
    `backend/app/main.py`.
  - `HSTS_MAX_AGE`: desligado por padrão. Ligar só com certificado confiável em todos os aparelhos.
  - `engines/session/tabs.ts`: entrar, sair ou trocar de pessoa vale para todas as abas. O aviso
    não leva dados; cada aba pergunta ao servidor quem está conectado. Troca de pessoa recomeça
    as telas do zero (`key` em `SessionGate`).
  - `shared/ui/ErrorScreen.tsx` + `error.tsx`: tela que quebra mantém o menu e oferece recarregar.
- [x] 3.2 Desempenho e listas longas (PR #18, na `main`):
  - A lista de pacientes cortava em 500: quem passava disso sumia das telas. Agora
    `POST /patients/search` devolve páginas de 50 com o total (POST para o nome não ir à URL) e
    `GET /patients/{id}` busca um só. Nenhuma tela carrega todos os pacientes.
  - `features/patients/`: `usePatientPage` (lista), `usePatientChoice` + `PatientSelect`
    (formulários; o filtro aparece quando há mais de 50). `shared/ui/Pagination.tsx`.
  - `/dashboard` e `/protocols/pending` já trazem `patient_name`.
  - `engines/media/detector.ts`: ao abrir a captura, baixa os arquivos do detector (~9 MB na
    rede) para o cache. O detector em `vision/` não mudou.
  - Os arquivos do detector são reconferidos a cada uso (`max-age=0` com ETag) de propósito: cache
    longo poderia misturar modelo antigo com a versão registrada no laudo.
  - JS inicial já vem dividido por rota (~197 KB; ~2 KB por tela seguinte): nada a adiar.
- [x] 3.3 Acessibilidade (PR #19, na `main`):
  - `e2e/a11y.spec.ts` abre todas as telas nos dois temas, no computador e no celular, e reprova
    qualquer violação do axe (WCAG 2.2 AA e boas práticas) ou rolagem lateral a 320 px. Também
    confere login e cadastro só com o teclado.
  - Tema escuro: aba e vista selecionadas estavam ilegíveis (contraste 1,16). `.selected` não é
    mais pintado pelas regras gerais de botão.
  - `--focus` (tokens): contorno do foco com contraste mínimo de 3:1 em cada fundo.
  - `DataTable` exige `label` e rola pelo teclado. Toda tela tem um `h1`.
- [x] 3.4 Navegadores e desempenho (PR #20, na `main`):
  - `playwright.config.ts`: Chrome roda tudo; Firefox, iPhone e iPad (WebKit) e celular Android
    rodam login, segurança, fluxo principal, câmera e largura das telas. Localmente o padrão é
    só o Chrome.
  - O detector exige WebGL 2 dentro de um worker. No Linux sem tela, o Firefox só tem isso com
    janela (`xvfb-run`) e o WebKit não tem: por isso iPhone e iPad rodam no job `e2e-safari`
    (macOS) e Firefox e Android no job `e2e` (`E2E_EXTRA_BROWSERS=1`).
  - Computador sem aceleração gráfica (visto no Firefox do Windows sem placa de vídeo) não abre
    o detector: a tela agora orienta o que fazer (`detectorError`), em vez do texto da biblioteca.
  - O WebKit do Playwright não tem câmera falsa: **câmera e gravação em iPhone/iPad só se conferem
    em aparelho real** (roteiro na Fase 4).
  - `e2e/performance.spec.ts` substitui o Lighthouse, que não entra em telas com login: reprova
    acima de 250 KB de JS, 2,5 s de carregamento (LCP) ou 0,1 de deslocamento (CLS).
  - Protocolos e ROM esperam os pacientes antes de desenhar os cartões, para nada pular na tela.

**Fase 2 — rotas e features**

- [x] 2.1 URLs reais (PR #14, na `main`):
  - `app/(clinica)/`: uma pasta por tela. As páginas só leem o endereço e chamam `features/`.
  - `features/session/SessionGate.tsx`: login, bloqueio, plataforma ou clínica. O endereço não
    muda no login: quem volta cai na mesma tela. Outra pessoa no mesmo aparelho vai para o início.
  - `features/shell/`: menu, topo e cabeçalho. O item ativo sai de `navigation.ts`.
  - `features/patients`, `assessments`, `dashboard`, `protocols`, `rom`, `settings`.
  - `shared/routes.ts`: única fonte de endereços.
  - `shared/providers/UnsavedChanges.tsx`: alteração não salva segura o menu e o botão voltar.
- [x] 2.2 Telas grandes divididas (PR #15, na `main`):
  - `components/` acabou: tudo vive em `features/`.
  - `features/assessments/results/`: `Results` só monta; medidas, qualidade, registros e
    interpretação são peças próprias. As regras de salvar ficam em `useInterpretation`.
  - `features/protocols/`: roteiro, lista de etapas, editor, captura e conclusão.
  - `engines/autosave.ts` + `shared/hooks/useAutosave.ts`: salvamento automático em fila, usado
    pela etapa e pela conclusão. Nunca duas gravações ao mesmo tempo.
  - `useUnsavedGuard(dirty)`: qualquer formulário segura a tela; só libera quando todos salvarem.
- [x] 2.3 Plataforma e capturas (PR #16, na `main`):
  - `app/(app)/layout.tsx` tem a sessão; dentro dele, `(clinica)/` e `plataforma/` são áreas
    separadas. `AccessArea` leva cada perfil para a sua; quem protege os dados é o servidor.
  - `/plataforma`, `/plataforma/clinicas`, `/plataforma/usuarios`, `/plataforma/auditoria`.
  - `features/access/`: usuários e acessos, usado pela clínica e pela plataforma.
  - `features/assessments/capture/`: regras em `usePhotoCapture`, `useVideoJobs` e
    `shared/hooks/useVideoRecorder`; as telas só desenham.
  - `engines/media/image.ts`: preparo da foto. Lado de 1920 e JPEG 0,95 chegam à análise:
    **não mudar**.
  - `engines/domain/series.ts`: contas do gráfico de movimento (só exibição).

Regras das rotas que não podem ser perdidas:

- Nome de paciente e texto de busca nunca vão para a URL nem para o título da aba: ficariam no
  histórico do navegador e nos logs. Só o id.
- Formulário enviado sai do histórico (`router.replace`): voltar não o reabre.
- Avaliação aberta sempre busca a versão atual (`refetchOnMount: "always"`) antes de mostrar.

**Fase 1 — motores**

- [x] 1.1 `engines/` em TypeScript puro (PR #10, na `main`):
  - `http/client.ts` e `http/errors.ts`: única saída para o backend e erros em português.
  - `session/access.ts`: aviso de sessão expirada ou acesso bloqueado.
  - `domain/`: `labels.ts`, `formatters.ts`, `datetime.ts`, `form.ts`.
  - `media/`: `camera.ts`, `files.ts` (limites e formatos), `download.ts` (PDF).
- [x] 1.2 Contratos e hooks (PR #12, na `main`):
  - `engines/api/endpoints.ts`: objeto `kinua` com todas as operações do backend. Tela não
    escreve URL nem importa `http/client` (o ESLint barra).
  - `engines/api/openapi.json` e `openapi.gen.ts`: corpos de requisição gerados do FastAPI.
    Mudou o backend? `python backend/scripts/export_openapi.py` e `npm run contract`.
    O CI falha se um dos dois estiver desatualizado.
  - `engines/api/schemas.ts`: respostas conferidas com Zod (`zod/mini`). Resposta fora do
    formato vira `ContractError`; o console recebe só nomes de campos, nunca valores.
  - `shared/api/`: `queries.ts` (chave de cache + busca juntas) e `client.ts` (regras do cache).
  - `shared/hooks/`: `useApiQuery`, `useApiMutation`, `useApiAction`, `useCamera`,
    `usePoseLoop`, `useDebounced`.
- [x] 1.3 Componentes de interface base (PR #13, na `main`), em `shared/ui/`:
  - `Button.tsx` (variantes; o botão só com ícone exige `aria-label`), `Field.tsx` (texto, área de
    texto, lista, caixa de seleção, arquivo, busca), `DataTable.tsx`, `feedback.tsx` (erro, selo,
    barra de progresso), `EmptyState.tsx`, `MetricCard.tsx`.
  - `ConfirmProvider.tsx`: `useConfirm()` no lugar do `window.confirm`. Foco começa em Cancelar,
    Esc cancela e a perda de sessão também cancela.
  - `shared/brand/`: logotipo e ilustrações (antes em `components/brand/`).
  - Tela não usa `<button>`, `<input>`, `<select>`, `<textarea>`, `<table>` nem `confirm` direto:
    o ESLint barra em `app/` e `features/`.

Regras do cache que não podem ser perdidas:

- `networkMode: "always"`: na intranet o servidor responde mesmo sem internet.
- Nada recarrega sozinho ao focar a janela ou reconectar: o profissional pode estar escrevendo.
- Ao trocar de usuário ou perder a sessão, `setSession` apaga tudo da memória.
- `PatientForm` guarda a versão do paciente de quando abriu; é ela que protege contra
  sobrescrever a edição de outra pessoa.

**Fase 0 — rede de segurança** (PR #1, na `main`)

- [x] 0.1 Next 16.5.3 (corrige RCE crítica), React 19.3.1, Node 24, versões fixas. `npm audit`: 0.
- [x] 0.2 ESLint (next, react-hooks, jsx-a11y, typescript). 0 erros; 21 avisos de hooks com
      teto no CI. Zero avisos desde a 2.3: qualquer aviso novo quebra o CI.
- [x] 0.3 `npm run audit` no CI (falha em alta/crítica) + Dependabot semanal.
- [x] 0.4 E2E no CI: job `e2e` com stack sintética completa. 15/15 passando no GitHub.
      Fixado no Ubuntu 24.04: no 26.04 o PortAudio exige servidor de áudio e o MediaPipe não carrega.
- [x] Job `frontend-image`: constrói a imagem Docker (Node 24) e confere se ela responde.
- [x] 0.5 Linha de base de acessibilidade, Lighthouse e bundle (abaixo).

## Linha de base (21/12/2026, antes da refatoração)

| Métrica | Valor | Meta |
|---|---|---|
| Lighthouse login: Performance | 96 | ≥ 90 |
| Lighthouse login: Acessibilidade | 100 | ≥ 95 |
| Lighthouse login: Boas práticas | 96 | ≥ 95 |
| Lighthouse login: SEO | 63 (esperado: `noindex` proposital) | n/a |
| LCP login | 2,6 s | < 2,5 s |
| JS total (gzip, todos os chunks) | ~208 KB, carregado numa rota só | JS inicial < 250 KB e por rota |
| axe (8 telas × 2 temas) | 0 críticas; 15 `color-contrast` (14 no tema claro); 14 `label-content-name-mismatch` (menu lateral) | 0 sérias |
| ESLint | 0 erros, 21 avisos | 0 avisos |
| Testes unitários | 10 (4 arquivos) | `engines/` com 90% de cobertura |
| E2E | 15 cenários (14 + acessibilidade) | todos os fluxos críticos |

## Pendências anotadas para o backend

As pendências anotadas durante o frontend (sessão que acabava em uso, erro de vídeo sem registro, respostas sem formato declarado, `/docs`
em produção, cookie `__Host-` e segundo fator) foram resolvidas nas fases 6 e 7.

## Segurança para a internet

- `engines/security/api-routes.mjs` é a lista do que o navegador pode pedir à API. Rota nova usada em
  `endpoints.ts` precisa entrar ali (há um teste que cobra).
- `e2e/attacks.spec.ts`: 19 grupos de ataque contra o sistema inteiro no ar. Todo ataque novo que
  aparecer vira um teste ali.
- `infra/entrada/`: HTTPS e limites por endereço; ver `docs/deployment.md`.
- `security.yml`: OWASP ZAP, CodeQL, Trivy na imagem e teste da porta de entrada, toda semana.
- Imagens Docker fixadas pela impressão digital; o Dependabot abre PR quando sai uma nova.
- Trusted Types não foi ligado: o app não grava HTML vindo de dados e a CSP com nonce já barra o script.

## Próximos passos

- Escolher o servidor, onde guardar as cópias e quem recebe os avisos; então ligar a operação lá.
- Revisar os PRs do UI/UX.
- Roteiro nos aparelhos reais. Lista completa: [`../roadmap.md`](../roadmap.md).

## Como rodar

```sh
cd frontend
npm ci && npm run prepare:vision
npm run typecheck && npm run lint && npm test && npm run build
# E2E (precisa de PostgreSQL descartável, ffmpeg e Chrome):
E2E_DATABASE_URL=postgresql+psycopg://usuario:senha@127.0.0.1:5432/kinua_e2e scripts/e2e-stack.sh
```

## Histórico

| Data | Etapa | Resultado |
|---|---|---|
| 21/12/2026 | Fase 0 | Dependências atualizadas, ESLint, auditoria no CI, E2E no CI, linha de base |
| 21/12/2026 | Fase 1.1 | Motores puros criados e usados por todas as telas; download de PDF e de mídia agora também detecta sessão expirada |
| 21/12/2026 | Fase 1.2 | Contratos com o backend e hooks de dados, câmera e pose em todas as telas; 127 testes unitários, 18/18 E2E (novos: comparação de avaliações, troca de sessão e resposta inválida); avisos do ESLint de 21 para 12; JS total de ~208 para ~236 KB gzip (TanStack Query e Zod) |
| 21/12/2026 | Fase 1.3 | Componentes de interface em todas as telas; 138 testes unitários, 18/18 E2E; 72 imagens comparadas antes/depois sem mudança de aparência (só varia a animação de carregamento do player de vídeo do navegador); confirmações do navegador trocadas por janela própria; envio de arquivo acessível pelo teclado; JS total ~238 KB gzip |
| 21/12/2026 | Fase 2.1 | URLs reais em todas as telas da clínica; `page.tsx` de 910 linhas dividido (maior arquivo novo: 145); 158 testes unitários, 25 cenários E2E (7 novos de navegação); avisos do ESLint de 12 para 11; aparência conferida em 76 imagens; JS inicial ~200 KB |
| 21/12/2026 | Fase 2.2 | `components/` virou `features/`; Resultados (452 linhas) e Protocolo (449) divididos em peças de até 148; salvamento automático virou motor testado; 164 testes unitários, 25/25 E2E; avisos do ESLint de 11 para 3; aparência conferida em 80 imagens |
| 21/12/2026 | Fase 2.3 | Plataforma com URLs e área própria; `PlatformAdmin` (640), `VideoCapture` (424) e `Capture` (360) divididos; maior tela com 218 linhas; 191 testes unitários, 26/26 E2E; ESLint com zero avisos; aparência conferida em 88 imagens. Fecha a Fase 2 |
| 21/12/2026 | Fase 3.1 | Política de conteúdo com nonce, sessão sincronizada entre abas e telas de erro; 204 testes unitários, 219 do backend, 32 cenários E2E (6 novos de segurança); aparência conferida em 88 imagens; JS inicial ~197 KB |
| 21/12/2026 | Fase 3.2 | Pacientes em páginas com busca no servidor, sem o corte de 500; detector pré-carregado (0 byte baixado ao abrir a câmera, antes 9 MB); 212 testes unitários, 226 do backend, 33 cenários E2E; aparência conferida em 88 imagens |
| 21/12/2026 | Fase 3.3 | Zero violações do axe em 20 telas × 2 temas × 2 tamanhos; abas do tema escuro corrigidas; uso por teclado testado; 212 testes unitários, 35 cenários E2E; aparência conferida em 88 imagens |
| 21/12/2026 | Fase 3.4 | Testes também em Firefox, iPhone, iPad e Android; limites de peso e velocidade no CI (maior tela: 188 KB de JS); 213 testes unitários, 41 cenários E2E no Chrome. Fecha a Fase 3 |
| 21/12/2026 | Fase 4.1 | Cadastro e revisão não se perdem ao trocar de tela; foco no conteúdo novo; 242 testes unitários (29 novos, os primeiros de tela), 45 cenários E2E |
| 21/12/2026 | Fase 4.2 | Daltonismo testado nos 4 tipos e nos 2 temas; toque e alto contraste; 257 testes unitários |
| 22/12/2026 | Fases 4.3 a 4.5 | Varredura do código, 321 testes unitários cobrindo todas as telas, OWASP ZAP sem risco alto ou médio, documentação. Fecha o desenvolvimento do frontend |
| 22/12/2026 | Fase 4.6 | Front para a internet: rotas da API por lista, porta de entrada com HTTPS e limites, 16 grupos de ataque de ponta a ponta, CodeQL e Trivy; 322 testes unitários |
| 22/12/2026 | Fase 4.7 | Opção de alto contraste (AAA) no menu e menu inteiro visível em notebook; 333 testes unitários |
| 22/12/2026 | Fase 4.8 | Preparação para o UI/UX: estilos por área, variáveis de letra, espaço e canto, catálogo em `/catalogo` e modo ao vivo; aparência idêntica em 42 telas (estilo calculado de cada elemento); 339 testes unitários, 64 cenários E2E |
| 22/12/2026 | Fases 5.1 e 5.2 | Varredura do banco com testes de carga e segurança; plano enviado para aprovação; documentação reorganizada e atualizada |
| 28/12/2026 | Fase 5 | Plano do banco concluído em 7 etapas (PRs 30 em diante) |
| 28/12/2026 | Fase 6 | Segurança do backend: convite, senha, segunda etapa, sessão e respostas declaradas (PRs 40 a 43, 45 e 46). A chave de acesso fica para depois do piloto |
| 28/12/2026 | Fase 7 | Operação: registros, saúde do processador, vigia, restauração de teste e atualização com um comando (PRs 47 a 50 e 52) |
| 28/12/2026 | Alertas do GitHub | CodeQL e Dependabot conferidos e corrigidos (PRs 44 e 51) |
