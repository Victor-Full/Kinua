"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";

type Unsaved = {
  pending: boolean;
  hold: (id: string, held: boolean) => void;
  leave: (path: string) => void;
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
  const router = useRouter();
  const leaving = useRef(false);
  const hold = useCallback((id: string, held: boolean) => {
    setHolders((current) => {
      const next = new Set(current);
      if (held) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const leave = useCallback(
    (path: string) => {
      if (!window.history.state?.[GUARD]) return router.replace(path);
      // Tira antes o endereço repetido, para "voltar" não reabrir o formulário.
      leaving.current = true;
      window.addEventListener(
        "popstate",
        () => {
          leaving.current = false;
          router.replace(path);
        },
        { once: true },
      );
      window.history.back();
    },
    [router],
  );
  useEffect(() => {
    if (!pending) return;
    const stay = () => {
      if (!leaving.current) holdPosition();
    };
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    holdPosition();
    window.addEventListener("popstate", stay);
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("popstate", stay);
      window.removeEventListener("beforeunload", warn);
    };
  }, [pending]);
  const value = useMemo(
    () => ({ pending, hold, leave }),
    [pending, hold, leave],
  );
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

/**
 * Sai de um formulário que já foi salvo ou descartado, mesmo com a alteração
 * ainda marcada como pendente. O formulário não fica no histórico.
 */
export function useLeaveForm(): (path: string) => void {
  return useUnsavedChanges().leave;
}
