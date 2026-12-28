import type { Metadata } from "next";
import RecoverPassword from "@/features/session/RecoverPassword";

export const metadata: Metadata = { title: "Senha" };

export default function Page() {
  return <RecoverPassword />;
}
