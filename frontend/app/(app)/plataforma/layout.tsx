import PlatformShell from "@/features/platform/PlatformShell";
import AccessArea from "@/features/session/AccessArea";

export default function PlatformLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AccessArea area="platform">
      <PlatformShell>{children}</PlatformShell>
    </AccessArea>
  );
}
