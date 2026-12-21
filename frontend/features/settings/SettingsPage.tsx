"use client";
import SettingsView from "@/components/SettingsView";
import { useSession } from "@/features/session/SessionGate";
import PageHeading from "@/features/shell/PageHeading";

export default function SettingsPage() {
  const { user } = useSession();
  return (
    <>
      <PageHeading title="Configurações" canAssess={false} />
      <SettingsView user={user} />
    </>
  );
}
