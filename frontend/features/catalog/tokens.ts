/** Variáveis de `app/tokens.css` mostradas no catálogo. Um teste confere se falta alguma. */
export const colorGroups: { title: string; tokens: [string, string][] }[] = [
  {
    title: "Marca",
    tokens: [
      ["brand-navy", "Azul da marca"],
      ["brand-teal", "Verde da marca"],
      ["brand-mint", "Verde claro"],
      ["brand-coral", "Coral, borda de erro"],
      ["brand-gray", "Cinza"],
      ["brand-white", "Branco"],
    ],
  },
  {
    title: "Telas",
    tokens: [
      ["bg", "Fundo da página"],
      ["surface", "Fundo de painel e campo"],
      ["ink", "Texto principal"],
      ["muted", "Texto de apoio"],
      ["line", "Linhas e bordas de painel"],
      ["control-line", "Borda de campo"],
    ],
  },
  {
    title: "Destaque e gráficos",
    tokens: [
      ["accent", "Botões, links e lado principal do gráfico"],
      ["accent-hover", "Botão com o mouse em cima"],
      ["accent-soft", "Fundo da opção escolhida"],
      ["focus", "Contorno do foco pelo teclado"],
      ["chart-secondary", "Lado oposto do gráfico"],
    ],
  },
  {
    title: "Menu",
    tokens: [
      ["sidebar", "Fundo do menu"],
      ["on-sidebar", "Texto do menu"],
      ["sidebar-line", "Linhas do menu"],
      ["sidebar-active", "Item atual"],
    ],
  },
  {
    title: "Avisos e acesso",
    tokens: [
      ["danger", "Texto de erro"],
      ["danger-soft", "Fundo de erro"],
      ["warning", "Texto de atenção"],
      ["warning-soft", "Fundo de atenção"],
      ["access-ok", "Texto de acesso liberado"],
      ["access-ok-soft", "Fundo de acesso liberado"],
      ["access-blocked", "Texto de acesso bloqueado"],
      ["access-blocked-soft", "Fundo de acesso bloqueado"],
      ["access-page", "Fundo da tela de bloqueio"],
      ["qr-paper", "Fundo do QR code"],
      ["qr-ink", "Pontos do QR code"],
    ],
  },
];

const steps = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${prefix}-${i + 1}`);

export const textTokens = steps("text", 15);
export const spaceTokens = steps("space", 9);
export const radiusTokens = [
  "radius-xs",
  "radius-sm",
  "radius-md",
  "radius-pill",
  "radius-round",
];
export const shadowTokens = ["shadow", "shadow-raised"];
