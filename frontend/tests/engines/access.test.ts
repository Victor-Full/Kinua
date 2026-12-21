import { expect, it } from "vitest";
import { accessLabel } from "@/engines/domain/access";
import { formatExpiry } from "@/engines/domain/formatters";
import type { Access } from "@/engines/api/types";

const access = (part: Partial<Access> = {}): Access => ({
  allowed: true,
  code: null,
  expires_at: null,
  days_remaining: null,
  ...part,
});

it.each<[string, Partial<Access>, object]>([
  ["CANCELADO", { allowed: false, code: "subscription_cancelled" }, {}],
  ["EXPIRADO", { allowed: false, code: "user_access_expired" }, {}],
  ["NÃO INICIADO", { allowed: false, code: "access_not_started" }, {}],
  ["SUSPENSO", { allowed: false, code: "account_disabled" }, { trial: true }],
  ["TESTE", { days_remaining: 3 }, { trial: true }],
  ["ILIMITADO", {}, { unlimited: true }],
  ["VENCE EM BREVE", { days_remaining: 7 }, {}],
  ["ATIVO", { days_remaining: 8 }, {}],
  ["ATIVO", {}, {}],
])("%s", (label, part, options) => {
  expect(accessLabel(access(part), options)).toBe(label);
});

it("vencimento vazio quer dizer sem expiração", () => {
  expect(formatExpiry(null)).toBe("Sem expiração");
  expect(formatExpiry("2027-01-31T15:00:00Z")).toContain("2027");
});
