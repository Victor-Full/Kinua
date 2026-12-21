import type { Metadata } from "next";
import ROMView from "@/features/rom/ROMView";
import { patientFrom, type PatientQuery } from "@/shared/patientQuery";

export const metadata: Metadata = { title: "ROM" };

export default async function Page({ searchParams }: PatientQuery) {
  const patientId = await patientFrom(searchParams);
  return <ROMView key={patientId} patientId={patientId} />;
}
