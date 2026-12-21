import type { Metadata } from "next";
import NewAssessment from "@/features/assessments/NewAssessment";
import { patientFrom, type PatientQuery } from "@/shared/patientQuery";

export const metadata: Metadata = { title: "Nova avaliação" };

export default async function Page({ searchParams }: PatientQuery) {
  const patientId = await patientFrom(searchParams);
  return <NewAssessment key={patientId} patientId={patientId} />;
}
