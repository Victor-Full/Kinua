"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";

type Unsaved = { pending: boolean; setPending: (value: boolean) => void };

const UnsavedContext = createContext<Unsaved | null>(null);
const GUARD = "kinuaGuard";

/** Repete o endereço atual no histórico para "voltar" cair na mesma tela. */
function holdPosition() {
  if (window.history.state?.[GUARD]) return;
  window.history.pushState({ [GUARD]: true }, "", window.location.href);
}

/**
 * Impede sair da tela enquanto houver alteração não salva, inclusive pelo botão
 * voltar do navegador. Fechar ou recarregar a aba é tratado por `beforeunload`
 * em quem tem o formulário.
 */
export function UnsavedChangesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!pending) return;
    holdPosition();
    window.addEventListener("popstate", holdPosition);
    return () => window.removeEventListener("popstate", holdPosition);
  }, [pending]);
  const value = useMemo(() => ({ pending, setPending }), [pending]);
  return <UnsavedContext value={value}>{children}</UnsavedContext>;
}

export function useUnsavedChanges(): Unsaved {
  const value = useContext(UnsavedContext);
  if (!value) throw new Error("UnsavedChangesProvider ausente");
  return value;
}

/** Navegação pedida por botão ou busca. Não sai com alteração pendente. */
export function useNavigate() {
  const router = useRouter();
  const { pending } = useUnsavedChanges();
  return useCallback(
    (path: string) => {
      if (!pending) router.push(path);
    },
    [router, pending],
  );
}
