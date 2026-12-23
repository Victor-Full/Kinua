import type { Access } from "../api/types";

/** Situação do acesso em uma palavra, para o selo das tabelas. */
export function accessLabel(
  access: Access,
  { trial = false, unlimited = false } = {},
): string {
  if (access.code === "invite_pending") return "CONVIDADO";
  if (access.code === "subscription_cancelled") return "CANCELADO";
  if (access.code?.includes("expired")) return "EXPIRADO";
  if (access.code === "access_not_started") return "NÃO INICIADO";
  if (!access.allowed) return "SUSPENSO";
  if (trial) return "TESTE";
  if (unlimited) return "ILIMITADO";
  if (access.days_remaining !== null && access.days_remaining <= 7)
    return "VENCE EM BREVE";
  return "ATIVO";
}
