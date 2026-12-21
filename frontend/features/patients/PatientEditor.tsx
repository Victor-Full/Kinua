"use client";
import { useRouter } from "next/navigation";
import type { Patient } from "@/engines/api/types";
import PatientForm from "@/components/PatientForm";
import { useSession } from "@/features/session/SessionGate";
import PageHeading from "@/features/shell/PageHeading";
import { routes } from "@/shared/routes";
import { PatientLoaded } from "./PatientsLoaded";
import { patientsDescription } from "./texts";

/** Cadastro (sem `id`) ou edição de um paciente. */
export default function PatientEditor({ id }: { id?: string }) {
  const router = useRouter();
  const { user } = useSession();
  // `replace`: depois de salvar, "voltar" não reabre o formulário.
  const form = (patient?: Patient) => (
    <PatientForm
      isDemo={user.is_demo}
      patient={patient}
      onCancel={() =>
        router.replace(patient ? routes.patient(patient.id) : routes.patients)
      }
      onSaved={(saved) => router.replace(routes.patient(saved.id))}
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
