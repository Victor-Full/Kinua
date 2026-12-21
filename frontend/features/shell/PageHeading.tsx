"use client";
import { Plus } from "lucide-react";
import { useNavigate } from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";

export default function PageHeading({
  title,
  eyebrow = "KINUA",
  description = "",
  patientId,
  canAssess = true,
}: {
  title: string;
  eyebrow?: string;
  description?: string;
  /** Paciente que já vem escolhido em "Nova avaliação". */
  patientId?: string;
  canAssess?: boolean;
}) {
  const navigate = useNavigate();
  return (
    <div className="page-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {canAssess && (
        <Button onClick={() => navigate(routes.newAssessment(patientId))}>
          <Plus size={18} />
          Nova avaliação
        </Button>
      )}
    </div>
  );
}
