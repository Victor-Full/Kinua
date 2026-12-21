import AccessArea from "@/features/session/AccessArea";
import ClinicShell from "@/features/shell/ClinicShell";

export default function ClinicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AccessArea area="clinic">
      <ClinicShell>{children}</ClinicShell>
    </AccessArea>
  );
}
