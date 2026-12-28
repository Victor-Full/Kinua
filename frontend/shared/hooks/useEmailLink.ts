import { useEffect, useEffectEvent, useState } from "react";
import { useApiMutation } from "./useApiMutation";

/**
 * Link de uso único que chega por e-mail. O código vem depois do `#` e some da
 * barra de endereço: não fica no histórico nem aparece numa captura de tela.
 * `check` diz de quem é o link, sem gastá-lo.
 */
export function useEmailLink<Owner>(check: (token: string) => Promise<Owner>) {
  const [link, setLink] = useState<{ token: string; owner: Owner } | null>(
    null,
  );
  const { run, busy, error } = useApiMutation(async (token: string) => {
    setLink(null);
    return { token, owner: await check(token) };
  });
  const open = useEffectEvent(() => {
    const found = window.location.hash.slice(1);
    if (!found) return;
    window.history.replaceState(null, "", window.location.pathname);
    void run(found, setLink);
  });
  useEffect(() => {
    open();
    // Outro link aberto na mesma aba não recarrega a página.
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  return { token: link?.token ?? "", owner: link?.owner, busy, error };
}
