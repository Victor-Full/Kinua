"use client";
import { useState } from "react";
import { kinua } from "@/engines/api/endpoints";
import type { TwoFactorSetup as Setup } from "@/engines/api/types";
import { formText } from "@/engines/domain/form";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { Button } from "@/shared/ui/Button";
import CodeField from "@/shared/ui/CodeField";
import { ErrorMessage } from "@/shared/ui/feedback";

/**
 * Liga a verificação em um celular: ler o QR code e confirmar o primeiro código.
 * Quem já usa entra com `started`, depois de confirmar o código atual.
 */
export default function TwoFactorSetup({
  started = null,
  onEnabled,
}: {
  started?: Setup | null;
  /** Recebe os códigos de reserva, que só aparecem uma vez. */
  onEnabled: (codes: string[]) => void;
}) {
  const { run, busy, error } = useApiAction();
  const [setup, setSetup] = useState(started);

  function confirm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = formText(new FormData(e.currentTarget), "code");
    void run(async () =>
      onEnabled((await kinua.enableTwoFactor(code)).recovery_codes),
    );
  }

  if (!setup)
    return (
      <div>
        <p>
          Além da senha, o KINUA pede um código que só aparece no seu celular.
          Assim, uma senha roubada não abre os dados dos pacientes.
        </p>
        <p>
          Instale um aplicativo de códigos, como Google Authenticator, Microsoft
          Authenticator ou 2FAS.
        </p>
        <ErrorMessage message={error} />
        <Button
          fullWidth
          disabled={busy}
          onClick={() =>
            void run(async () => setSetup(await kinua.setupTwoFactor("")))
          }
        >
          Já tenho o aplicativo
        </Button>
      </div>
    );
  return (
    <form onSubmit={confirm}>
      <p>No aplicativo, toque em adicionar conta e leia este QR code.</p>
      <svg
        className="qr-code"
        role="img"
        aria-label="QR code para o aplicativo de códigos"
        viewBox={`-4 -4 ${setup.qr.size + 8} ${setup.qr.size + 8}`}
        shapeRendering="crispEdges"
      >
        <path d={setup.qr.path} />
      </svg>
      <p>
        Está no próprio celular? <a href={setup.uri}>Abra no aplicativo</a> ou
        digite esta chave: <code className="setup-key">{setup.secret}</code>
      </p>
      <CodeField />
      <ErrorMessage message={error} />
      <Button fullWidth type="submit" disabled={busy}>
        {busy ? "Conferindo…" : "Ligar verificação"}
      </Button>
    </form>
  );
}
