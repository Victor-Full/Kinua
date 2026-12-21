"use client";
import { ROMLauncher } from "@/components/ROM";
import { PatientsLoaded } from "@/features/patients/PatientsLoaded";
import PageHeading from "@/features/shell/PageHeading";
import { useNavigate } from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";

export default function ROMView({ patientId }: { patientId?: string }) {
  const navigate = useNavigate();
  return (
    <>
      <PageHeading title="ROM" patientId={patientId} />
      <PatientsLoaded>
        {(patients) => (
          <ROMLauncher
            key={patientId}
            patients={patients}
            patientId={patientId}
            onOpen={(id) => navigate(routes.assessment(id))}
          />
        )}
      </PatientsLoaded>
    </>
  );
}
