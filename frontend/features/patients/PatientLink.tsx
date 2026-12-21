"use client";
import { ArrowUpRight } from "lucide-react";
import type { Patient } from "@/engines/api/types";
import { useNavigate } from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";

const initials = (name: string) =>
  name
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0])
    .join("");

export default function PatientLink({
  patient,
  detail,
}: {
  patient: Patient;
  detail?: string;
}) {
  const navigate = useNavigate();
  return (
    <Button
      className="patient-link"
      onClick={() => navigate(routes.patient(patient.id))}
    >
      <span className="avatar">
        {detail ? initials(patient.name) : patient.name[0]}
      </span>
      {detail ? (
        <span>
          <strong>{patient.name}</strong>
          <small>{detail}</small>
        </span>
      ) : (
        <strong>{patient.name}</strong>
      )}
      <ArrowUpRight size={detail ? 17 : 18} />
    </Button>
  );
}
