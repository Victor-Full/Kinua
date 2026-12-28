"use client";
import { useEffect, useRef, useState } from "react";
import { kinua } from "@/engines/api/endpoints";
import type { User } from "@/engines/api/types";
import { queries } from "@/shared/api/queries";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { useKeepSession } from "@/shared/hooks/useKeepSession";
import { Button } from "@/shared/ui/Button";
import { ErrorMessage } from "@/shared/ui/feedback";

/** Mantém a sessão enquanto há uso e avisa nos últimos minutos. */
export default function SessionEnding({ ending }: { ending: User["ending"] }) {
  useKeepSession();
  const dialog = useRef<HTMLDialogElement>(null);
  const [read, setRead] = useState(false);
  const { run, busy, error } = useApiAction({
    invalidates: [queries.me().queryKey],
  });
  // O limite total avisa uma vez; o tempo sem uso, sempre que voltar a faltar.
  const open = !!ending && (ending.renewable || !read);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  if (!open) return null;
  const minutes = Math.max(1, Math.ceil(ending.seconds_left / 60));
  const close = () =>
    ending.renewable ? void run(kinua.keepSession) : setRead(true);
  return (
    <dialog
      ref={dialog}
      className="confirm-dialog"
      role="alertdialog"
      aria-labelledby="session-ending"
      aria-describedby="session-ending-text"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <h2 id="session-ending">Você ainda está aí?</h2>
      <p id="session-ending-text">
        {ending.renewable
          ? "Sem uso, o KINUA encerra a sessão para proteger os pacientes."
          : "Por segurança, a sessão tem um limite de horas. Salve o que estiver aberto e entre de novo."}{" "}
        Faltam cerca de {minutes} min.
      </p>
      <ErrorMessage message={error} />
      <div className="button-row">
        <Button disabled={busy} onClick={close}>
          {ending.renewable ? "Continuar conectado" : "Entendi"}
        </Button>
      </div>
    </dialog>
  );
}
