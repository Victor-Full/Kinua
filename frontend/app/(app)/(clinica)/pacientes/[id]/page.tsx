import type { Metadata } from "next";
import PatientDetail from "@/features/patients/PatientDetail";

// Sem o nome do paciente: o título da aba fica no histórico do navegador.
export const metadata: Metadata = { title: "Paciente" };

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PatientDetail key={id} id={id} />;
}
