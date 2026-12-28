import type { Metadata } from "next";
import AcceptInvite from "@/features/session/AcceptInvite";

export const metadata: Metadata = { title: "Convite" };

export default function Page() {
  return <AcceptInvite />;
}
