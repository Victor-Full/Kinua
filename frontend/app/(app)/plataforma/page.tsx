import type { Metadata } from "next";
import PlatformOverview from "@/features/platform/PlatformOverview";

export const metadata: Metadata = { title: "Plataforma" };

export default function Page() {
  return <PlatformOverview />;
}
