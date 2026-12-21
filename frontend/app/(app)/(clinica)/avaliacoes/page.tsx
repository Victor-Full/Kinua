import type { Metadata } from "next";
import PatientChooser from "@/features/patients/PatientChooser";

export const metadata: Metadata = { title: "Avaliações" };

export default function Page() {
  return (
    <PatientChooser
      title="Avaliações"
      description="Da captura à revisão profissional."
      heading="Histórico por paciente"
    />
  );
}
