"use client";
import type { Patient } from "@/engines/api/types";
import { queries } from "@/shared/api/queries";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useNavigate } from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";
import EmptyState from "@/shared/ui/EmptyState";
import { Loading, LoadError } from "@/shared/ui/feedback";

/** Espera a lista de pacientes: os formulários escolhem o inicial a partir dela. */
export function PatientsLoaded({
  children,
}: {
  children: (patients: Patient[]) => React.ReactNode;
}) {
  const { data, error, reload } = useApiQuery(queries.patients());
  return (
    <>
      <LoadError message={error} onRetry={reload} />
      {data
        ? children(data)
        : !error && <Loading>Carregando pacientes…</Loading>}
    </>
  );
}

/** O paciente do endereço, ou o aviso de que ele não existe nesta clínica. */
export function PatientLoaded({
  id,
  children,
}: {
  id: string;
  children: (patient: Patient, patients: Patient[]) => React.ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <PatientsLoaded>
      {(patients) => {
        const patient = patients.find((p) => p.id === id);
        if (patient) return children(patient, patients);
        return (
          <section className="panel">
            <EmptyState
              title="Paciente não encontrado"
              description="O endereço pode estar errado ou o paciente não pertence à sua clínica."
            />
            <Button onClick={() => navigate(routes.patients)}>
              Ver pacientes
            </Button>
          </section>
        );
      }}
    </PatientsLoaded>
  );
}
