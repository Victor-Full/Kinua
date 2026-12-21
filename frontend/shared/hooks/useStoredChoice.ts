import { useCallback, useSyncExternalStore } from "react";

const EVENT = "kinua-choice";
// Vale quando o navegador bloqueia o armazenamento local.
const memory = new Map<string, string>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

function subscribe(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  // Outra aba do mesmo navegador mudou a preferência.
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

/** Preferência de aparência lembrada neste aparelho. Nunca para dados clínicos. */
export function useStoredChoice(
  key: string,
  fallback: string,
): [string, (value: string) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => read(key) ?? fallback,
    () => fallback,
  );
  const choose = useCallback(
    (next: string) => {
      memory.set(key, next);
      try {
        localStorage.setItem(key, next);
      } catch {}
      window.dispatchEvent(new Event(EVENT));
    },
    [key],
  );
  return [value, choose];
}
