"use client";
import type { Patient } from "@/engines/api/types";
import PatientForm from "./PatientForm";
import { useSession } from "@/features/session/SessionGate";
import PageHeading from "@/features/shell/PageHeading";
import { useLeaveForm } from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";
import { PatientLoaded } from "./PatientLoaded";
import { patientsDescription } from "./texts";

/** Cadastro (sem `id`) ou edição de um paciente. */
export default function PatientEditor({ id }: { id?: string }) {
  const leave = useLeaveForm();
  const { user } = useSession();
  const form = (patient?: Patient) => (
    <PatientForm
      isDemo={user.is_demo}
      patient={patient}
      onCancel={() =>
        leave(patient ? routes.patient(patient.id) : routes.patients)
      }
      onSaved={(saved) => leave(routes.patient(saved.id))}
    />
  );
  return (
    <>
      <PageHeading
        title="Pacientes"
        description={patientsDescription}
        patientId={id}
      />
      {id ? <PatientLoaded id={id}>{form}</PatientLoaded> : form()}
    </>
  );
}
