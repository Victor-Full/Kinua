import SessionGate from "@/features/session/SessionGate";

export default function SignedInLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <SessionGate>{children}</SessionGate>;
}
