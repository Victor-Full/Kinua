import { useEffect } from "react";
import { kinua } from "@/engines/api/endpoints";

/** Intervalo mínimo entre dois avisos de uso ao servidor. */
export const KEEP_EVERY_MS = 5 * 60_000;
const SIGNS_OF_USE = ["pointerdown", "keydown", "wheel"] as const;

/**
 * Conta como uso só o que a pessoa faz: tocar, clicar, digitar ou rolar. Uma
 * tela esquecida aberta continua lendo do servidor, mas deixa a sessão vencer.
 */
export function useKeepSession() {
  useEffect(() => {
    let last = 0;
    function used() {
      if (Date.now() - last < KEEP_EVERY_MS) return;
      last = Date.now();
      // Sem conexão, o próximo toque tenta de novo.
      void kinua.keepSession().catch(() => (last = 0));
    }
    for (const sign of SIGNS_OF_USE)
      window.addEventListener(sign, used, { passive: true, capture: true });
    return () => {
      for (const sign of SIGNS_OF_USE)
        window.removeEventListener(sign, used, { capture: true });
    };
  }, []);
}
