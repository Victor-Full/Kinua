import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type RGB = [number, number, number];

// Como cada tipo de daltonismo total enxerga (Machado, Oliveira e Fernandes, 2009).
const visions: Record<string, RGB[]> = {
  "visão comum": [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
  acromatopsia: [
    [0.2126, 0.7152, 0.0722],
    [0.2126, 0.7152, 0.0722],
    [0.2126, 0.7152, 0.0722],
  ],
};

const css = readFileSync("app/tokens.css", "utf8");
function readTheme(selector: string): Record<string, string> {
  const start = css.indexOf(selector + " {");
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]),
  );
}
const light = readTheme(":root");
const themes = {
  claro: light,
  escuro: { ...light, ...readTheme('[data-theme="dark"]') },
};
const highContrast = readTheme('[data-contrast="high"]');
const highThemes = {
  "claro com alto contraste": { ...light, ...highContrast },
  "escuro com alto contraste": {
    ...themes.escuro,
    ...highContrast,
    ...readTheme('[data-contrast="high"][data-theme="dark"]'),
  },
};

function color(theme: Record<string, string>, name: string): RGB {
  const value = theme[name];
  const alias = value.match(/^var\(--([\w-]+)\)$/);
  if (alias) return color(theme, alias[1]);
  return [1, 3, 5].map((start) => {
    const channel = parseInt(value.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  }) as RGB;
}

function luminance(rgb: RGB, vision: RGB[]): number {
  const seen = vision.map((row) => {
    const value = row[0] * rgb[0] + row[1] * rgb[1] + row[2] * rgb[2];
    return Math.min(1, Math.max(0, value));
  });
  return 0.2126 * seen[0] + 0.7152 * seen[1] + 0.0722 * seen[2];
}

// [cor, fundo, contraste mínimo da WCAG]: 4,5 para texto, 3 para gráfico e borda.
const pairs: [string, string, number][] = [
  ["ink", "bg", 4.5],
  ["ink", "surface", 4.5],
  ["muted", "bg", 4.5],
  ["muted", "surface", 4.5],
  ["accent", "surface", 4.5],
  ["accent", "accent-soft", 4.5],
  ["danger", "surface", 4.5],
  ["danger", "danger-soft", 4.5],
  ["warning", "warning-soft", 4.5],
  ["on-sidebar", "sidebar", 4.5],
  ["chart-secondary", "surface", 3],
  ["control-line", "surface", 3],
  ["control-line", "bg", 3],
  ["focus", "surface", 3],
  ["focus", "bg", 3],
];

function weakPairs(
  theme: Record<string, string>,
  vision: RGB[],
  required: (minimum: number) => number,
): string[] {
  return pairs.flatMap(([front, back, minimum]) => {
    const [dark, bright] = [front, back]
      .map((name) => luminance(color(theme, name), vision))
      .sort((a, b) => a - b);
    const contrast = (bright + 0.05) / (dark + 0.05);
    return contrast < required(minimum)
      ? [`${front} em ${back}: ${contrast.toFixed(2)} < ${required(minimum)}`]
      : [];
  });
}

describe.each(Object.entries(themes))("tema %s", (_, theme) => {
  it.each(Object.entries(visions))("legível com %s", (_name, vision) => {
    expect(weakPairs(theme, vision, (minimum) => minimum)).toEqual([]);
  });
});

// Nível AAA: 7 para texto. Gráfico e borda sobem de 3 para 4,5.
describe.each(Object.entries(highThemes))("tema %s", (_, theme) => {
  it.each(Object.entries(visions))("contraste AAA com %s", (_name, vision) => {
    const strong = (minimum: number) => (minimum === 3 ? 4.5 : 7);
    expect(weakPairs(theme, vision, strong)).toEqual([]);
  });
});
