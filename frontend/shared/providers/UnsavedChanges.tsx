"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";

type Unsaved = {
  pending: boolean;
  hold: (id: string, held: boolean) => void;
};

const UnsavedContext = createContext<Unsaved | null>(null);
const GUARD = "kinuaGuard";

/** Repete o endereço atual no histórico para "voltar" cair na mesma tela. */
function holdPosition() {
  if (window.history.state?.[GUARD]) return;
  window.history.pushState({ [GUARD]: true }, "", window.location.href);
}

/**
 * Impede sair da tela enquanto houver alteração não salva, inclusive pelo botão
 * voltar do navegador, e pede confirmação para fechar ou recarregar a aba.
 */
export function UnsavedChangesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  // Uma tela pode ter mais de um formulário: só libera quando todos salvarem.
  const [holders, setHolders] = useState<ReadonlySet<string>>(new Set());
  const pending = holders.size > 0;
  const hold = useCallback((id: string, held: boolean) => {
    setHolders((current) => {
      const next = new Set(current);
      if (held) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  useEffect(() => {
    if (!pending) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    holdPosition();
    window.addEventListener("popstate", holdPosition);
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("popstate", holdPosition);
      window.removeEventListener("beforeunload", warn);
    };
  }, [pending]);
  const value = useMemo(() => ({ pending, hold }), [pending, hold]);
  return <UnsavedContext value={value}>{children}</UnsavedContext>;
}

export function useUnsavedChanges(): Unsaved {
  const value = useContext(UnsavedContext);
  if (!value) throw new Error("UnsavedChangesProvider ausente");
  return value;
}

/** Segura a pessoa na tela enquanto `dirty` for verdadeiro. */
export function useUnsavedGuard(dirty: boolean): void {
  const id = useId();
  const { hold } = useUnsavedChanges();
  useEffect(() => {
    if (!dirty) return;
    hold(id, true);
    return () => hold(id, false);
  }, [dirty, hold, id]);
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
