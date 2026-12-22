import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { apiRoutes } from "@/engines/security/api-routes.mjs";
import { pagePolicy, transportSecurity } from "@/engines/security/csp";

const directive = (policy: string, name: string) =>
  policy.split("; ").find((part) => part.startsWith(name + " "));

it("só libera script com o nonce da resposta", () => {
  const policy = pagePolicy({ nonce: "abc" });
  expect(directive(policy, "script-src")).toBe(
    "script-src 'self' 'nonce-abc' 'strict-dynamic'",
  );
  expect(directive(policy, "style-src")).toBe("style-src 'self' 'nonce-abc'");
  expect(policy).not.toContain("unsafe-eval");
});

it("não fala com nenhum outro servidor", () => {
  expect(pagePolicy({ nonce: "abc" })).not.toMatch(/https?:|\*/);
  expect(directive(pagePolicy({ nonce: "abc" }), "default-src")).toBe(
    "default-src 'none'",
  );
});

it("afrouxa apenas no servidor de desenvolvimento", () => {
  const policy = pagePolicy({ nonce: "abc", development: true });
  expect(directive(policy, "script-src")).toContain("'unsafe-eval'");
});

it.each([
  ["31536000", "max-age=31536000"],
  [undefined, null],
  ["", null],
  ["0", null],
  ["sim", null],
])("HSTS %s", (value, expected) => {
  expect(transportSecurity(value)).toBe(expected);
});

it("libera exatamente as rotas da API que o app usa", () => {
  const code = ["api/endpoints.ts", "media/download.ts"]
    .map((file) => readFileSync("engines/" + file, "utf8"))
    .join();
  const used = [...code.matchAll(/["`]\/([a-z-]+)(?=[/?"`])/g)]
    .map((match) => match[1])
    .filter((route) => route !== "api");
  expect([...new Set(used)].sort()).toEqual(apiRoutes);
});
