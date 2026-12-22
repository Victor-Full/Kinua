import type { ReactNode } from "react";
import {
  Check,
  CircleAlert,
  CircleCheck,
  Radio,
  TriangleAlert,
} from "lucide-react";
import { Button } from "./Button";
import { classNames } from "./classNames";

// Cada aviso tem ícone próprio: a cor sozinha não chega a quem é daltônico.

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
      <CircleAlert className="notice-icon" size={16} aria-hidden />
      {message}
      {action && <> {action}</>}
    </p>
  );
}

export function Warning({ children }: { children: ReactNode }) {
  return (
    <p className="warning">
      <TriangleAlert className="notice-icon" size={16} aria-hidden />
      {children}
    </p>
  );
}

/** Confirmação de que algo foi salvo. Fica sempre na tela para ser anunciada. */
export function SuccessMessage({ message }: { message: string }) {
  return (
    <p role="status" className="success">
      {message && <CircleCheck className="notice-icon" size={16} aria-hidden />}
      {message}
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

const badgeIcons = { positive: Check, live: Radio };

export function Badge({
  tone,
  children,
}: {
  tone?: "positive" | "live";
  children: ReactNode;
}) {
  const Icon = tone && badgeIcons[tone];
  return (
    <span className={classNames("badge", tone)}>
      {Icon && <Icon size={13} aria-hidden />}
      {children}
    </span>
  );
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
