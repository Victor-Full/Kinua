import { expect, it } from "vitest";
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
