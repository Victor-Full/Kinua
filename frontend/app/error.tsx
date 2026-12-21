"use client";
import ErrorScreen from "@/shared/ui/ErrorScreen";

/** Falha fora das áreas da clínica e da plataforma, como no login. */
export default function RootError() {
  return (
    <main className="access-page">
      <ErrorScreen />
    </main>
  );
}
