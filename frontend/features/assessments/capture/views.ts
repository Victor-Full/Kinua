export const views = [
  { key: "anterior", label: "Anterior" },
  { key: "posterior", label: "Posterior" },
  { key: "lateral_right", label: "Lateral direita" },
  { key: "lateral_left", label: "Lateral esquerda" },
];

export const nextView = (key: string): string | undefined =>
  views[views.findIndex((view) => view.key === key) + 1]?.key;
