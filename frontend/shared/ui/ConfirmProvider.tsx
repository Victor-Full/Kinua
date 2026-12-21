"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { onAccessDenied } from "@/engines/session/access";
import { Button } from "./Button";

type Question = {
  title: string;
  message: string;
  /** Diz o que vai acontecer: "Suspender usuário", não "OK". */
  confirmLabel: string;
};
type Ask = (question: Question) => Promise<boolean>;

const ConfirmContext = createContext<Ask | null>(null);

/** Pergunta ao usuário antes de uma ação difícil de desfazer. */
export function useConfirm(): Ask {
  const ask = useContext(ConfirmContext);
  if (!ask) throw new Error("useConfirm precisa do ConfirmProvider.");
  return ask;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const answer = useRef<((confirmed: boolean) => void) | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const titleId = useId(),
    messageId = useId();

  const settle = useCallback((confirmed: boolean) => {
    answer.current?.(confirmed);
    answer.current = null;
    setQuestion(null);
  }, []);

  const ask = useCallback<Ask>((next) => {
    // Uma pergunta por vez: a anterior conta como cancelada.
    answer.current?.(false);
    setQuestion(next);
    return new Promise((resolve) => (answer.current = resolve));
  }, []);

  useEffect(() => {
    if (question) dialog.current?.showModal();
  }, [question]);

  // Sem sessão, a pergunta não faz mais sentido.
  useEffect(() => onAccessDenied(() => settle(false)), [settle]);

  return (
    <ConfirmContext value={ask}>
      {children}
      {question && (
        <dialog
          ref={dialog}
          className="confirm-dialog"
          role="alertdialog"
          aria-labelledby={titleId}
          aria-describedby={messageId}
          // Tecla Esc.
          onCancel={(event) => {
            event.preventDefault();
            settle(false);
          }}
        >
          <h2 id={titleId}>{question.title}</h2>
          <p id={messageId}>{question.message}</p>
          <div className="button-row">
            {/* O foco começa na opção segura. */}
            <Button variant="secondary" onClick={() => settle(false)}>
              Cancelar
            </Button>
            <Button onClick={() => settle(true)}>
              {question.confirmLabel}
            </Button>
          </div>
        </dialog>
      )}
    </ConfirmContext>
  );
}
