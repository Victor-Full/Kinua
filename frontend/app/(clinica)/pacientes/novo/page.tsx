import type { Metadata } from "next";
import PatientEditor from "@/features/patients/PatientEditor";

export const metadata: Metadata = { title: "Novo paciente" };

export default function Page() {
  return <PatientEditor />;
}
