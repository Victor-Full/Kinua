import type { Metadata } from "next";
import PlatformUsers from "@/features/platform/PlatformUsers";

export const metadata: Metadata = { title: "Usuários e acessos" };

export default function Page() {
  return <PlatformUsers />;
}
