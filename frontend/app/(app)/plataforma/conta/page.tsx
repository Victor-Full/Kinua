import type { Metadata } from "next";
import AccountSecurity from "@/features/account/AccountSecurity";

export const metadata: Metadata = { title: "Minha conta" };

export default function Page() {
  return <AccountSecurity />;
}
