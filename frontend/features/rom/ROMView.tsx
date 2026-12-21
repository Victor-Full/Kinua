"use client";
import ROMLauncher from "./ROMLauncher";
import PageHeading from "@/features/shell/PageHeading";
import { useNavigate } from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";

export default function ROMView({ patientId }: { patientId?: string }) {
  const navigate = useNavigate();
  return (
    <>
      <PageHeading title="ROM" patientId={patientId} />
      <ROMLauncher
        key={patientId}
        patientId={patientId}
        onOpen={(id) => navigate(routes.assessment(id))}
      />
    </>
  );
}
