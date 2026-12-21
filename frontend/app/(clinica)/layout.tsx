import SessionGate from "@/features/session/SessionGate";
import ClinicShell from "@/features/shell/ClinicShell";

export default function ClinicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SessionGate>
      <ClinicShell>{children}</ClinicShell>
    </SessionGate>
  );
}
