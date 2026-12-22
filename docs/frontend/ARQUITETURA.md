# Arquitetura do frontend

Como o código está organizado e como acrescentar uma tela sem quebrar o que já existe.
O estado do trabalho fica em [`CONTEXTO.md`](CONTEXTO.md).

## Camadas

Cada camada só importa as que estão abaixo dela. O ESLint reprova o contrário.

```text
app/        endereços (App Router). Cada page.tsx só monta uma tela de features/
features/   telas e regras de cada assunto: patients, assessments, protocols, rom…
shared/     o que várias telas usam: componentes, hooks, cache, endereços
engines/    lógica sem React: HTTP, contratos, datas, mídia, salvamento, sessão
vision/     detector corporal. CONGELADO: não alterar
```

| Preciso de… | Onde está |
|---|---|
| Chamar o backend | `engines/api/endpoints.ts` (`kinua.*`). É o único lugar com caminhos da API |
| Formato de uma resposta | `engines/api/schemas.ts` (Zod, conferido ao receber) |
| Formato de um envio | gerado do OpenAPI: `npm run contract` |
| Ler dados numa tela | `queries.*` em `shared/api/queries.ts` com `useApiQuery` |
| Salvar algo | `useApiMutation` (atualiza leituras) ou `useApiAction` |
| Salvar sozinho enquanto digita | `useAutosave` |
| Não perder o que foi digitado | `useUnsavedGuard(pendente)`; para sair do formulário, `useLeaveForm` |
| Ir para outra tela | `useNavigate` com `routes.*` (`shared/routes.ts`) |
| Botão, campo, tabela, aviso | `shared/ui/`. Tag HTML direta é erro no ESLint |
| Confirmar uma ação | `useConfirm` |
| Câmera, gravação, detector | `useCamera`, `useVideoRecorder`, `usePoseLoop` |
| Data, ângulo, percentual | `engines/domain/formatters.ts` |
| Nome em português de um código | `engines/domain/labels.ts` e `audit.ts` |

## Criar uma funcionalidade

1. **Contrato.** Acrescente o endpoint em `endpoints.ts`, a resposta em `schemas.ts` e, se o
   backend mudou, rode `npm run contract`.
2. **Leitura.** Acrescente a chave e a busca em `queries`.
3. **Tela.** Crie `features/<assunto>/NomeView.tsx`. Se passar de umas 200 linhas, separe em peças;
   regra que não depende de React vai para `engines/`.
4. **Endereço.** Crie `app/(app)/(clinica)/<caminho>/page.tsx` e o endereço em `shared/routes.ts`.
   No endereço vão só ids. Nome de paciente e texto de busca nunca.
5. **Testes.** Veja abaixo.
6. **Contexto.** Atualize `CONTEXTO.md`.

## Regras que valem para toda tela

- Nenhuma informação só pela cor: ícone, texto ou traço junto.
- Funciona pelo teclado, cabe em 390 px de largura e tem alvo de toque de 44 px.
- Mostra o que está carregando, o erro com "Tentar de novo" e o caso vazio. "Vazio" só depois
  que a resposta chegou.
- Dado de paciente não vai para endereço, título da aba, log nem armazenamento do navegador.
- Nenhum script, fonte ou imagem de outro site: a política de conteúdo bloqueia, e a intranet pode
  não ter internet.

## Testes

| O quê | Onde | Comando |
|---|---|---|
| Lógica e hooks | `tests/engines`, `tests/shared` | `npm test` |
| Telas | `tests/features` (`setup.tsx` monta com os provedores; `fixtures.ts` tem os dados) | `npm test` |
| Fluxo completo com servidor real | `e2e/` | `scripts/e2e-stack.sh` |
| Acessibilidade | `e2e/a11y.spec.ts`: tela nova entra na lista | idem |
| Regras de estilo e catálogo | `tests/app/styles.test.ts`, `tests/features/catalog.test.tsx` | `npm test` |
| Cores para daltônicos | `tests/app/color-vision.test.ts` | `npm test` |
| Ataques conhecidos (OWASP ZAP) | `security/zap.yaml` | `scripts/e2e-stack.sh zap` |

O CI reprova abaixo de 90% de cobertura em `engines`, `features` e `shared`, com qualquer aviso do
ESLint, violação de acessibilidade, tela com mais de 250 KB de JavaScript ou carregamento acima de
2,5 s. `scripts/e2e-stack.sh` precisa de um banco descartável: nunca aponte para dados reais.

## Decisões que não valem ser refeitas

- **CSS comum, dividido por área** (`app/styles/`), ligado em `globals.css`. Migrar para CSS Modules
  mudaria todas as telas sem ganho para a clínica. Cor, letra, espaço e canto ficam em `tokens.css`.
  A ordem dos `@import` importa: peças comuns, áreas, acessibilidade por último. Ver
  [GUIA-VISUAL.md](GUIA-VISUAL.md).
- **Catálogo próprio em `/catalogo`, sem Storybook.** Uma página do próprio app mostra as peças reais,
  sem dependência nova. Só abre em desenvolvimento ou com `CATALOGO=1`.
- **Sem comparação de imagens no CI.** O resultado muda com a fonte e a placa de vídeo da máquina
  e gera alarme falso. A comparação é feita à mão quando o CSS muda.
- **Páginas montadas a cada pedido.** É o que permite o nonce da política de conteúdo.
