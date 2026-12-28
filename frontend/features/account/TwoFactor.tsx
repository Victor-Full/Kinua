"use client";
import { useState } from "react";
import { kinua } from "@/engines/api/endpoints";
import type { TwoFactorSetup as Setup } from "@/engines/api/types";
import { formText } from "@/engines/domain/form";
import { queries } from "@/shared/api/queries";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { Button } from "@/shared/ui/Button";
import CodeField from "@/shared/ui/CodeField";
import { ErrorMessage, SuccessMessage } from "@/shared/ui/feedback";
import RecoveryCodes from "./RecoveryCodes";
import TwoFactorSetup from "./TwoFactorSetup";

/** Troca de celular e códigos de reserva novos. As duas pedem o código atual. */
export default function TwoFactor() {
  const status = useApiQuery(queries.twoFactor());
  const { run, busy, error } = useApiAction({
    invalidates: [queries.twoFactor().queryKey],
  });
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [message, setMessage] = useState("");

  function submit(e: React.SyntheticEvent<HTMLFormElement, SubmitEvent>) {
    e.preventDefault();
    const code = formText(new FormData(e.currentTarget), "code");
    const change = e.nativeEvent.submitter?.dataset.action === "change";
    setMessage("");
    void run(async () => {
      if (change) setSetup(await kinua.setupTwoFactor(code));
      else setCodes((await kinua.newRecoveryCodes(code)).recovery_codes);
    });
  }
  function done() {
    setCodes([]);
    setMessage("Verificação em dia. Só os códigos novos valem.");
    void status.reload();
  }

  return (
    <section className="panel" aria-busy={busy || status.loading}>
      <h2>Verificação em duas etapas</h2>
      {codes.length > 0 ? (
        <RecoveryCodes codes={codes} onDone={done} />
      ) : setup || status.data?.enabled === false ? (
        <TwoFactorSetup
          started={setup}
          onEnabled={(next) => {
            setSetup(null);
            setCodes(next);
          }}
        />
      ) : status.data ? (
        <form onSubmit={submit}>
          <p>
            Ligada. Códigos de reserva que restam:{" "}
            <strong>{status.data.recovery_codes_left}</strong>.
          </p>
          <CodeField />
          <div className="button-row">
            <Button
              variant="secondary"
              type="submit"
              data-action="codes"
              disabled={busy}
            >
              Gerar códigos de reserva
            </Button>
            <Button
              variant="secondary"
              type="submit"
              data-action="change"
              disabled={busy}
            >
              Trocar de celular
            </Button>
          </div>
        </form>
      ) : (
        status.loading && <p role="status">Carregando…</p>
      )}
      <ErrorMessage message={error || status.error} />
      <SuccessMessage message={message} />
    </section>
  );
}
