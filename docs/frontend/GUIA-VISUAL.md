# Guia visual

Para quem vai mexer na aparência do KINUA. Não é preciso conhecer o resto do código.

## Ver a mudança na hora

Requisitos: [Node 24](https://nodejs.org) e o projeto clonado. Na pasta `frontend`:

```sh
npm ci          # só na primeira vez
npm run dev
```

Abra `http://127.0.0.1:3000/catalogo`. A página mostra todas as peças, nos temas claro, escuro e alto
contraste, **sem login e sem servidor**. Salvou o arquivo, a página muda sozinha.

Se o KINUA já estiver aberto na porta 3000, use `npm run dev:telas` e `http://127.0.0.1:3001/catalogo`.

Para ver as telas de verdade, com dados fictícios, ligue também o servidor (precisa do Docker). Na
pasta do projeto:

```sh
docker compose -f compose.yaml -f compose.dev.yaml up -d db backend worker
cd frontend
npm run dev:telas
```

Abra `http://127.0.0.1:3001`. Quem usa um nome próprio no Compose (`-p kinua-local`) repete o mesmo
nome aqui, para usar o mesmo banco e os mesmos logins.

## Para mudar X, mexa em Y

| Quero mudar | Arquivo |
|---|---|
| Cor, letra, espaço, canto ou sombra em todo o sistema | `app/tokens.css` |
| Botões | `app/styles/ui/button.css` |
| Campos, busca e envio de arquivo | `app/styles/ui/field.css` |
| Avisos, selos, progresso e tela vazia | `app/styles/ui/feedback.css` |
| Tabelas e troca de página | `app/styles/ui/table.css` |
| Painéis e títulos de seção | `app/styles/ui/panel.css` |
| Pergunta de confirmação | `app/styles/ui/dialog.css` |
| Menu lateral, topo e menu do celular | `app/styles/areas/shell.css` |
| Nomes e ícones do menu | `features/shell/navigation.ts` |
| Login | `app/styles/areas/login.css` |
| Início | `app/styles/areas/dashboard.css` |
| Paciente e cabeçalho da avaliação | `app/styles/areas/patients.css` |
| Captura por foto e vídeo | `app/styles/areas/capture.css` |
| Medidas e revisão, gráfico e mapa do corpo | `app/styles/areas/results.css` |
| Protocolos e ROM | `app/styles/areas/protocols.css` |
| Administração da plataforma e tela de bloqueio | `app/styles/areas/platform.css` |
| Logotipo e ilustração | `app/styles/areas/brand.css` e `shared/brand/` |
| Alto contraste, toque e redução de movimento | `app/styles/accessibility.css` |

Os caminhos partem de `frontend/`. O texto e a ordem das peças ficam nos `.tsx` de `features/`.

## Variáveis

Tudo em `app/tokens.css`. Mudar o valor ali muda todas as telas.

- **Letras:** `--text-1` (9 px) a `--text-15` (40 px).
- **Espaços:** `--space-1` (4 px) a `--space-9` (48 px).
- **Cantos:** `--radius-xs`, `-sm`, `-md`, `-pill` e `-round`.
- **Cores:** `:root` é o tema claro. Logo abaixo ficam o escuro e os dois de alto contraste. Cor nova
  precisa de valor em cada um, a menos que seja igual em todos.

Os valores são os que já existiam: a escala organiza, não redesenha. Ainda há 14 tamanhos de título e
vários espaços (10, 14, 18 e 22 px) escritos à mão, fora da escala. Decidir se entram nela é trabalho
de design.

## O que não mudar

- **`vision/`**: o detector e o desenho do esqueleto sobre a foto fazem parte da análise.
- **Ícone, traço ou anel ao lado da cor.** Sem eles, quem é daltônico perde a informação.
- **"Apoio à avaliação. Decisão profissional."**: o sistema não dá diagnóstico.

## Antes de abrir o PR

```sh
npm run lint
npm test
```

Os testes reprovam cor com pouco contraste (também para daltônicos), cor escrita fora de `tokens.css`,
arquivo de estilo esquecido e variável que não aparece no catálogo. No GitHub, todas as telas passam
pela verificação de acessibilidade nos dois temas, no computador e no celular.

Peça nova entra em `shared/ui/` e no catálogo (`features/catalog/Catalog.tsx`).
