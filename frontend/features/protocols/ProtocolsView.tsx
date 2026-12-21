"use client";
import ProtocolCatalog from "@/components/ProtocolCatalog";
import { PatientsLoaded } from "@/features/patients/PatientsLoaded";
import PageHeading from "@/features/shell/PageHeading";
import { useNavigate } from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";

export default function ProtocolsView({ patientId }: { patientId?: string }) {
  const navigate = useNavigate();
  return (
    <>
      <PageHeading title="Protocolos" patientId={patientId} />
      <PatientsLoaded>
        {(patients) => (
          <ProtocolCatalog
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
