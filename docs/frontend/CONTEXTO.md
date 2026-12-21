# Memória de contexto — Frontend KINUA

Arquivo vivo. **Atualizar ao fim de cada etapa** (o que foi feito, decisões, próximos passos).
Quem retomar o trabalho (pessoa ou agente) começa lendo este arquivo.

## Objetivo

Deixar o frontend 100% pronto, seguro e testado para a entrega em intranet nas clínicas
(prazo: fim de janeiro/2027). Depois seguir para o backend.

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
| Repositório | Público por enquanto (cota de CI). Nunca commitar `.env` nem dados reais |

## Estado atual

**Fase 1 — motores** (branch `fase-1/engines`)

- [x] 1.1 `engines/` em TypeScript puro, com 100% das funções testadas e mínimo de 90% no CI:
  - `http/client.ts`: `api`, `post`, `patch`, `upload`, `apiBlob`. Única saída para o backend.
  - `http/errors.ts`: `ApiError`, `errorMessage`.
  - `session/access.ts`: aviso de sessão expirada ou acesso bloqueado.
  - `domain/`: `labels.ts`, `formatters.ts`, `datetime.ts`.
  - `media/`: `camera.ts`, `files.ts` (limites e formatos), `download.ts` (PDF).
  - `api/`: tipos do backend (escritos à mão até a 1.2).
- [ ] 1.2 Hooks `useApiQuery`/`useApiMutation` (TanStack Query), `useCamera`, `usePoseLoop`;
      Zod e tipos gerados do OpenAPI.
- [ ] 1.3 Componentes de UI base.

O ESLint impede `fetch` direto nas telas e React dentro de `engines/`.

**Fase 0 — rede de segurança** (PR #1, na `main`)

- [x] 0.1 Next 16.5.3 (corrige RCE crítica), React 19.3.1, Node 24, versões fixas. `npm audit`: 0.
- [x] 0.2 ESLint (next, react-hooks, jsx-a11y, typescript). 0 erros; 21 avisos de hooks com
      teto no CI (`--max-warnings 21`), que só pode diminuir.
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

- O worker (`app/jobs.py`) descarta o erro real quando um vídeo falha: nada vai para o log.
  Na clínica isso deixaria o suporte sem diagnóstico. Resolver na etapa de logs.

## Próximos passos

- Fase 1 — partes 1.2 e 1.3 (acima).
- Fase 2 — rotas e `features/`.
- Fase 3 — CSP com nonce, sessão entre abas, performance, correções do axe.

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
