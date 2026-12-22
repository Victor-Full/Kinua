"use client";
import { ArrowUpRight } from "lucide-react";
import EmptyState from "@/shared/ui/EmptyState";
import {
  assessmentKindLabels,
  assessmentStatusLabels,
} from "@/engines/domain/labels";
import { formatDate } from "@/engines/domain/formatters";
import type { AssessmentSummary } from "@/engines/api/types";
import { Button } from "@/shared/ui/Button";
import { DataTable } from "@/shared/ui/DataTable";
import { Badge } from "@/shared/ui/feedback";
export default function AssessmentTable({
  list,
  patientName,
  onOpen,
}: {
  list: (AssessmentSummary & { patient_name?: string })[];
  /** Quando a lista inteira é de um paciente só. */
  patientName?: string;
  onOpen: (id: string) => void;
}) {
  if (!list.length)
    return (
      <EmptyState description="Inicie uma avaliação para registrar a primeira captura." />
    );
  return (
    <DataTable
      label="Avaliações"
      columns={["Paciente / avaliação", "Data", "Estado", "Abrir"]}
    >
      {list.map((a) => {
        const name = a.patient_name ?? patientName ?? "Paciente";
        return (
          <tr key={a.id}>
            <td>
              <strong>{name}</strong>
              <small>{assessmentKindLabels[a.kind]}</small>
            </td>
            <td>{formatDate(a.created_at)}</td>
            <td>
              <Badge tone={a.status === "completed" ? "positive" : undefined}>
                {assessmentStatusLabels[a.status]}
              </Badge>
            </td>
            <td>
              <Button
                variant="icon"
                aria-label={`Abrir avaliação de ${name}, ${formatDate(a.created_at)}`}
                onClick={() => onOpen(a.id)}
              >
                <ArrowUpRight size={18} />
              </Button>
            </td>
          </tr>
        );
      })}
    </DataTable>
  );
}
