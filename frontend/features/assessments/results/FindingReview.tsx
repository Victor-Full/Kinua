"use client";
import { useState } from "react";
import { Check, X } from "lucide-react";
import { kinua } from "@/engines/api/endpoints";
import type { Finding, ReviewInput } from "@/engines/api/types";
import { formatDateTime, formatPercent } from "@/engines/domain/formatters";
import { useApiMutation } from "@/shared/hooks/useApiMutation";
import { useUnsavedGuard } from "@/shared/providers/UnsavedChanges";
import { Button } from "@/shared/ui/Button";
import { Badge, ErrorMessage } from "@/shared/ui/feedback";
import { TextAreaField } from "@/shared/ui/Field";

const stateNames: Record<string, string> = {
  needs_review: "A revisar",
  professional_confirmed: "Confirmado",
  professional_rejected: "Descartado",
  detected: "Detectado",
};

/** Revisão profissional de um registro. */
export default function FindingReview({
  finding,
  disabled,
  onReviewed,
  onLocate,
}: {
  finding: Finding;
  disabled: boolean;
  onReviewed: () => Promise<void>;
  onLocate?: () => void;
}) {
  const [note, setNote] = useState("");
  const { run, busy, error } = useApiMutation((state: ReviewInput["state"]) =>
    kinua.reviewFinding(finding.id, { state, note }),
  );
  useUnsavedGuard(!disabled && note.trim() !== "");
  const review = (state: ReviewInput["state"]) =>
    run(state, () => {
      // Já aparece no histórico abaixo; limpa para não repetir na próxima.
      setNote("");
      return onReviewed();
    });
  return (
    <details className="finding">
      <summary>
        <span>{finding.description.split(":")[0]}</span>
        <Badge
          tone={
            finding.state === "professional_confirmed" ? "positive" : undefined
          }
        >
          {stateNames[finding.state]}
        </Badge>
      </summary>
      <div className="finding-body">
        <p>{finding.description}</p>
        {onLocate && (
          <Button variant="secondary" onClick={onLocate}>
            Ver instante do extremo observado (
            {((finding.explanation.timestamp_ms || 0) / 1000).toFixed(2)} s)
          </Button>
        )}
        <p className="muted">{finding.explanation.reason}</p>
        <p>
          Visibilidade dos landmarks:{" "}
          <strong>{formatPercent(finding.confidence)}</strong>. Não representa
          probabilidade clínica.
        </p>
        <TextAreaField
          label="Observação do fisioterapeuta"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={10000}
          disabled={disabled}
        />
        <div className="button-row">
          <Button
            disabled={busy || disabled}
            onClick={() => review("professional_confirmed")}
          >
            <Check size={16} />
            Confirmar medida
          </Button>
          <Button
            variant="secondary"

            disabled={busy || disabled}
            onClick={() => review("professional_rejected")}
          >
            <X size={16} />
            Descartar
          </Button>
          <Button
            variant="ghost"

            disabled={busy || disabled}
            onClick={() => review("needs_review")}
          >
            Reabrir revisão
          </Button>
        </div>
        {finding.reviews.map((r, i) => (
          <p key={i} className="small muted">
            {formatDateTime(r.created_at)} · {stateNames[r.state]}{" "}
            {r.note && "· " + r.note}
          </p>
        ))}
        <ErrorMessage message={error} />
      </div>
    </details>
  );
}
