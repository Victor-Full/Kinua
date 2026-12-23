"use client";
import { kinua } from "@/engines/api/endpoints";
import type { Patient } from "@/engines/api/types";
import { useSession } from "@/features/session/SessionGate";
import { queries } from "@/shared/api/queries";
import { useApiMutation } from "@/shared/hooks/useApiMutation";
import { Button } from "@/shared/ui/Button";
import { useConfirm } from "@/shared/ui/ConfirmProvider";
import { ErrorMessage } from "@/shared/ui/feedback";

/** Tira o paciente das listas sem apagar nada. Só o administrador da clínica. */
export default function ArchivePatient({ patient }: { patient: Patient }) {
  const { user } = useSession();
  const confirm = useConfirm();
  const { run, busy, error } = useApiMutation(
    (archived: boolean) => kinua.archivePatient(patient.id, archived),
    {
      invalidates: [queries.patients().queryKey, queries.dashboard().queryKey],
    },
  );
  const archived = Boolean(patient.archived_at);
  async function archive() {
    const confirmed = await confirm({
      title: `Arquivar ${patient.name}?`,
      message:
        "O paciente sai das listas e não recebe avaliações novas. O histórico fica guardado, e você pode reativar quando quiser.",
      confirmLabel: "Arquivar paciente",
    });
    if (confirmed) void run(true);
  }
  return (
    <>
      {archived && (
        <p className="info-box" role="status">
          Paciente arquivado. O histórico continua disponível para consulta.
        </p>
      )}
      {user.role === "admin" && (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => void (archived ? run(false) : archive())}
        >
          {archived ? "Reativar paciente" : "Arquivar paciente"}
        </Button>
      )}
      <ErrorMessage message={error} />
    </>
  );
}
