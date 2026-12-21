import { ErrorMessage } from "@/shared/ui/feedback";

export default function PlatformStatus({
  busy,
  message = "",
  error,
}: {
  busy: boolean;
  message?: string;
  error: string;
}) {
  return (
    <>
      <ErrorMessage message={error} />
      <p role="status">{busy ? "Carregando…" : message}</p>
    </>
  );
}
