import { globSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const files = globSync("app/styles/**/*.css");
const lines = files.flatMap((file) =>
  readFileSync(file, "utf8")
    .split("\n")
    .map((text) => ({ file, text: text.trim() })),
);

it("todo arquivo de estilo está ligado em globals.css", () => {
  const index = readFileSync("app/globals.css", "utf8");
  const missing = files.filter(
    (file) => !index.includes(file.replace("app/", "./")),
  );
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
