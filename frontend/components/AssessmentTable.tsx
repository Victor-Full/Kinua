"use client";
import { ArrowUpRight } from "lucide-react";
import EmptyState from "./ui/EmptyState";
import {
  assessmentKindLabels,
  assessmentStatusLabels,
} from "@/engines/domain/labels";
import { formatDate } from "@/engines/domain/formatters";
import type { Patient, AssessmentSummary } from "@/engines/api/types";
export default function AssessmentTable({
  list,
  patients,
  onOpen,
}: {
  list: AssessmentSummary[];
  patients: Patient[];
  onOpen: (id: string) => void;
}) {
  if (!list.length)
    return (
      <EmptyState description="Inicie uma avaliação para registrar a primeira captura." />
    );
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Paciente / avaliação</th>
            <th>Data</th>
            <th>Estado</th>
            <th>Abrir</th>
          </tr>
        </thead>
        <tbody>
          {list.map((a) => (
            <tr key={a.id}>
              <td>
                <strong>
                  {patients.find((p) => p.id === a.patient_id)?.name ||
                    "Paciente"}
                </strong>
                <small>{assessmentKindLabels[a.kind]}</small>
              </td>
              <td>{formatDate(a.created_at)}</td>
              <td>
                <span
                  className={
                    "badge " + (a.status === "completed" ? "positive" : "")
                  }
                >
                  {assessmentStatusLabels[a.status]}
                </span>
              </td>
              <td>
                <button
                  className="icon-button"
                  aria-label={"Abrir avaliação " + a.id}
                  onClick={() => onOpen(a.id)}
                >
                  <ArrowUpRight size={18} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
