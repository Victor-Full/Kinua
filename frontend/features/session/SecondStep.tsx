"use client";
import { useState } from "react";
import { kinua } from "@/engines/api/endpoints";
import type { User } from "@/engines/api/types";
import { formText } from "@/engines/domain/form";
import RecoveryCodes from "@/features/account/RecoveryCodes";
import TwoFactorSetup from "@/features/account/TwoFactorSetup";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { Button } from "@/shared/ui/Button";
import CodeField from "@/shared/ui/CodeField";
import { ErrorMessage } from "@/shared/ui/feedback";
import PublicCard from "./PublicCard";

/** Depois da senha: digitar o código ou, na primeira vez, ligar a verificação. */
export default function SecondStep({
  setup,
  onEnter,
  onLogout,
}: {
  setup: boolean;
  onEnter: (user: User) => void;
  onLogout: () => Promise<void>;
}) {
  const { run, busy, error } = useApiAction();
  const [reserve, setReserve] = useState(false);
  const [codes, setCodes] = useState<string[]>([]);
  const enter = async () => onEnter(await kinua.me());

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = formText(new FormData(e.currentTarget), "code");
    void run(async () => {
      await kinua.verifyCode(code);
      await enter();
    });
  }

  return (
    <PublicCard
      label="ACESSO PROFISSIONAL"
      title={setup ? "Proteja a sua conta" : "Verificação em duas etapas"}
      busy={busy}
    >
      {codes.length > 0 ? (
        <RecoveryCodes codes={codes} onDone={() => void run(enter)} />
      ) : setup ? (
        <TwoFactorSetup onEnabled={setCodes} />
      ) : (
        <form onSubmit={submit}>
          <p>
            {reserve
              ? "Digite um dos códigos de reserva que você guardou. Cada um vale uma vez."
              : "Abra o aplicativo de códigos no celular e digite o número de KINUA."}
          </p>
          <CodeField key={String(reserve)} reserve={reserve} />
          <Button fullWidth type="submit" disabled={busy}>
            {busy ? "Conferindo…" : "Confirmar"}
          </Button>
          {reserve && (
            <p>
              Perdeu também os códigos? Peça ao suporte do KINUA para liberar a
              sua conta.
            </p>
          )}
        </form>
      )}
      <ErrorMessage message={error} />
      {!codes.length && (
        <div className="button-row">
          {!setup && (
            <Button variant="secondary" onClick={() => setReserve(!reserve)}>
              {reserve ? "Usar o aplicativo" : "Estou sem o celular"}
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void run(onLogout)}
          >
            Voltar ao login
          </Button>
        </div>
      )}
    </PublicCard>
  );
}
