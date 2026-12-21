import type { Metadata } from "next";
import PatientList from "@/features/patients/PatientList";

export const metadata: Metadata = { title: "Pacientes" };

export default function Page() {
  return <PatientList />;
}
