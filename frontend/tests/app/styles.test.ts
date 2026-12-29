import { globSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

// No Windows, o caminho vem com barra invertida.
const files = globSync("app/styles/**/*.css").map((file) =>
  file.replaceAll("\\", "/"),
);
const lines = files.flatMap((file) =>
  readFileSync(file, "utf8")
    .split("\n")
    .map((text) => ({ file, text: text.trim() })),
);

it("todo arquivo de estilo está ligado em globals.css", () => {
  // Só o que está importado no começo da linha: comentário não conta.
  const linked = Array.from(
    readFileSync("app/globals.css", "utf8").matchAll(
      /^@import "\.\/(styles\/.+?)";/gm,
    ),
    ([, path]) => "app/" + path,
  );
  const missing = files.filter((file) => !linked.includes(file));
  expect(files.length).toBeGreaterThan(10);
  expect(missing).toEqual([]);
});

it("cor nova entra em tokens.css, não nas telas", () => {
  const loose = lines.filter(({ text }) => /#[0-9a-f]{3,8}\b/i.test(text));
  expect(loose).toEqual([]);
});

it("letra nova usa a escala de tokens.css", () => {
  const loose = lines.filter(({ text }) => /^font-size: \d+px/.test(text));
  // Títulos que ainda não seguem a escala. O número só pode cair.
  expect(loose.length).toBeLessThanOrEqual(14);
});
