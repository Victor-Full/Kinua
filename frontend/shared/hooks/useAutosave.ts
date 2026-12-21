import { useCallback, useEffect, useRef, useState } from "react";
import { createAutosave } from "@/engines/autosave";
import { errorMessage } from "@/engines/http/errors";

const DELAY = 900;

/**
 * Salva `value` sozinho pouco depois da última alteração. Use uma `key` por
 * registro: o valor inicial é lido só na primeira vez.
 */
export function useAutosave<T>({
  value,
  write,
  enabled = true,
}: {
  value: T;
  write: (value: T) => Promise<void>;
  enabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [initial] = useState(value);
  const [saved, setSaved] = useState(value);
  const latest = useRef({ value, write });
  useEffect(() => {
    latest.current = { value, write };
  });

  const engine = useRef<ReturnType<typeof createAutosave<T>> | null>(null);
  const flush = useCallback((): Promise<boolean> => {
    if (!enabled) return Promise.resolve(true);
    engine.current ??= createAutosave<T>({
      initial,
      read: () => latest.current.value,
      write: (next) => latest.current.write(next),
      onBusy: (next) => {
        if (next) setError("");
        setBusy(next);
      },
      onError: (reason) => setError(errorMessage(reason)),
      onSaved: setSaved,
    });
    return engine.current.flush();
  }, [enabled, initial]);

  const serialized = JSON.stringify(value);
  const dirty = enabled && serialized !== JSON.stringify(saved);
  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => void flush(), DELAY);
    return () => clearTimeout(timer);
    // `serialized`: cada alteração recomeça a contagem.
  }, [dirty, serialized, flush]);

  return { dirty, busy, error, flush };
}
