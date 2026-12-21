import type { Metadata } from "next";
import PatientEditor from "@/features/patients/PatientEditor";

// Sem o nome do paciente: o título da aba fica no histórico do navegador.
export const metadata: Metadata = { title: "Editar paciente" };

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PatientEditor key={id} id={id} />;
}
