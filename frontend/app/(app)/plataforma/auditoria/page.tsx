import type { Metadata } from "next";
import PlatformAudit from "@/features/platform/PlatformAudit";

export const metadata: Metadata = { title: "Auditoria" };

export default function Page() {
  return <PlatformAudit />;
}
