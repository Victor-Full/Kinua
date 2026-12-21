"use client";
import ProtocolCatalog from "./ProtocolCatalog";
import PageHeading from "@/features/shell/PageHeading";
import { useNavigate } from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";

export default function ProtocolsView({ patientId }: { patientId?: string }) {
  const navigate = useNavigate();
  return (
    <>
      <PageHeading title="Protocolos" patientId={patientId} />
      <ProtocolCatalog
        key={patientId}
        patientId={patientId}
        onOpen={(id) => navigate(routes.assessment(id))}
      />
    </>
  );
}
