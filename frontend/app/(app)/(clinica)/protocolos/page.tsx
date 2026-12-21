import type { Metadata } from "next";
import ProtocolsView from "@/features/protocols/ProtocolsView";
import { patientFrom, type PatientQuery } from "@/shared/patientQuery";

export const metadata: Metadata = { title: "Protocolos" };

export default async function Page({ searchParams }: PatientQuery) {
  const patientId = await patientFrom(searchParams);
  return <ProtocolsView key={patientId} patientId={patientId} />;
}
