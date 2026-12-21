"use client";
import type { Patient } from "@/engines/api/types";
import { queries } from "@/shared/api/queries";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useNavigate } from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";
import EmptyState from "@/shared/ui/EmptyState";
import { Loading, LoadError } from "@/shared/ui/feedback";

/** O paciente do endereço, ou o aviso de que ele não existe nesta clínica. */
export function PatientLoaded({
  id,
  children,
}: {
  id: string;
  children: (patient: Patient) => React.ReactNode;
}) {
  const navigate = useNavigate();
  const { data, error, reload } = useApiQuery(queries.patient(id));
  if (data) return children(data);
  if (error) return <LoadError message={error} onRetry={reload} />;
  if (data === undefined) return <Loading>Carregando paciente…</Loading>;
  return (
    <section className="panel">
      <EmptyState
        title="Paciente não encontrado"
        description="O endereço pode estar errado ou o paciente não pertence à sua clínica."
      />
      <Button onClick={() => navigate(routes.patients)}>Ver pacientes</Button>
    </section>
  );
}
