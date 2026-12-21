import type { Metadata } from "next";
import ClinicsAdmin from "@/features/platform/ClinicsAdmin";

export const metadata: Metadata = { title: "Clínicas" };

export default function Page() {
  return <ClinicsAdmin />;
}
