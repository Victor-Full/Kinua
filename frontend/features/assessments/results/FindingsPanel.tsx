"use client";
import { useState } from "react";
import type { Analysis } from "@/engines/api/types";
import { Badge } from "@/shared/ui/feedback";
import BodyMap from "./BodyMap";
import FindingReview from "./FindingReview";

/** Use com `key` por análise: o filtro de região recomeça a cada captura. */
export default function FindingsPanel({
  analysis,
  disabled,
  onReviewed,
  onLocate,
}: {
  analysis: Analysis;
  disabled: boolean;
  onReviewed: () => Promise<void>;
  onLocate: (frame: number) => void;
}) {
  const [region, setRegion] = useState("");
  return (
    <section className="panel review-panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">JULGAMENTO PROFISSIONAL</span>
          <h2>Registros para revisão</h2>
        </div>
        <Badge>
          {analysis.findings.filter((f) => f.state === "needs_review").length} a
          revisar
        </Badge>
      </div>
      <p className="muted">
        Confirme a qualidade da medida ou descarte o registro. A confirmação não
        constitui diagnóstico.
      </p>
      <BodyMap
        findings={analysis.findings}
        selected={region}
        onSelect={setRegion}
      />
      {analysis.findings
        .filter((f) => !region || f.region === region)
        .map((f) => (
          <FindingReview
            key={f.id}
            finding={f}
            disabled={disabled}
            onReviewed={onReviewed}
            onLocate={
              analysis.motion?.version && f.explanation.sample_index != null
                ? () => onLocate(f.explanation.sample_index!)
                : undefined
            }
          />
        ))}
    </section>
  );
}
