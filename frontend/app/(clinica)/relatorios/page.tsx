import type { Metadata } from "next";
import PatientChooser from "@/features/patients/PatientChooser";

export const metadata: Metadata = { title: "Relatórios" };

export default function Page() {
  return (
    <PatientChooser title="Relatórios" heading="Relatórios por paciente" />
  );
}
