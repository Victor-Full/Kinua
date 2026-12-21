import type { Metadata } from "next";
import AssessmentView from "@/features/assessments/AssessmentView";

// Sem o nome do paciente: o título da aba fica no histórico do navegador.
export const metadata: Metadata = { title: "Avaliação" };

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AssessmentView key={id} id={id} />;
}
