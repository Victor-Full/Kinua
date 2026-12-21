type Options<T> = {
  initial: T;
  /** Valor da tela no momento de gravar. */
  read: () => T;
  /** Grava no servidor; lança se falhar. */
  write: (value: T) => Promise<void>;
  onBusy?: (busy: boolean) => void;
  onError?: (error: unknown) => void;
  onSaved?: (value: T) => void;
};

/**
 * Salvamento em fila: nunca há duas gravações ao mesmo tempo, e cada uma leva o
 * valor mais novo. Sem isso, a resposta de um texto antigo poderia chegar depois
 * e apagar o que foi digitado em seguida.
 */
export function createAutosave<T>({
  initial,
  read,
  write,
  onBusy,
  onError,
  onSaved,
}: Options<T>) {
  let saved = JSON.stringify(initial);
  let queue: Promise<boolean> = Promise.resolve(true);

  async function saveLatest(): Promise<boolean> {
    const value = read();
    const serialized = JSON.stringify(value);
    if (serialized === saved) return true;
    onBusy?.(true);
    try {
      await write(value);
      saved = serialized;
      onSaved?.(value);
      return true;
    } catch (error) {
      onError?.(error);
      return false;
    } finally {
      onBusy?.(false);
    }
  }

  return {
    /** Grava o que faltar. Devolve se está tudo salvo. */
    flush(): Promise<boolean> {
      queue = queue.then(saveLatest);
      return queue;
    },
  };
}
