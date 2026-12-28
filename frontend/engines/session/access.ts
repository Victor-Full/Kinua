export type AccessStatus = {
  code: string;
  is_demo?: boolean;
  plan?: string;
  expires_at?: string | null;
  days_remaining?: number | null;
};

/** A senha já foi aceita; falta o código ou ligar a verificação. */
export const needsSecondStep = (status: AccessStatus) =>
  status.code === "two_factor_code" || status.code === "two_factor_setup";

const EVENT = "kinua-access-denied";

/** Avisa o app que a sessão terminou ou que o acesso foi bloqueado. */
export function notifyAccessDenied(status: AccessStatus): void {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: status }));
}

/** Registra um ouvinte e devolve a função que o remove. */
export function onAccessDenied(
  listener: (status: AccessStatus) => void,
): () => void {
  const handle = (event: Event) =>
    listener((event as CustomEvent<AccessStatus>).detail);
  window.addEventListener(EVENT, handle);
  return () => window.removeEventListener(EVENT, handle);
}
