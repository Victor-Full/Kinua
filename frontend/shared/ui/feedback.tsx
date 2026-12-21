import type { ReactNode } from "react";
import { Button } from "./Button";
import { classNames } from "./classNames";

/** Aviso de erro, lido na hora por leitores de tela. Sem mensagem, não aparece. */
export function ErrorMessage({
  message,
  action,
}: {
  message: string;
  action?: ReactNode;
}) {
  if (!message) return null;
  return (
    <p className="error" role="alert">
      {message}
      {action && <> {action}</>}
    </p>
  );
}

/** Leitura que falhou, com a opção de tentar de novo. */
export function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => unknown;
}) {
  return (
    <ErrorMessage
      message={message}
      action={
        <Button variant="ghost" onClick={() => void onRetry()}>
          Tentar de novo
        </Button>
      }
    />
  );
}

export function Loading({ children }: { children: ReactNode }) {
  return (
    <p className="muted" role="status">
      {children}
    </p>
  );
}

export function Badge({
  tone,
  children,
}: {
  tone?: "positive" | "live";
  children: ReactNode;
}) {
  return <span className={classNames("badge", tone)}>{children}</span>;
}

/** `value` vai de 0 a 1. */
export function ProgressBar({
  value,
  label,
}: {
  value: number;
  label: string;
}) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      className="progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <span style={{ width: percent + "%" }} />
    </div>
  );
}
