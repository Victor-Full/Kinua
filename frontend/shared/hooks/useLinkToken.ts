import { useEffect, useEffectEvent } from "react";

/**
 * Entrega o código que vem depois do `#` no link do e-mail e o apaga da barra
 * de endereço: não fica no histórico nem aparece numa captura de tela.
 */
export function useLinkToken(onToken: (token: string) => void) {
  const take = useEffectEvent(() => {
    const token = window.location.hash.slice(1);
    if (!token) return;
    window.history.replaceState(null, "", window.location.pathname);
    onToken(token);
  });
  useEffect(() => {
    take();
    // Outro link aberto na mesma aba não recarrega a página.
    window.addEventListener("hashchange", take);
    return () => window.removeEventListener("hashchange", take);
  }, []);
}
