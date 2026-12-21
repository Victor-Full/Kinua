"use client";
import { useState } from "react";
import { kinua } from "@/engines/api/endpoints";
import type { CaptureStart, ProtocolStep } from "@/engines/api/types";
import { sideLabels } from "@/engines/domain/labels";
import { queries } from "@/shared/api/queries";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { Button } from "@/shared/ui/Button";
import { ErrorMessage } from "@/shared/ui/feedback";
import { SelectField } from "@/shared/ui/Field";

/** Inicia a captura de uma etapa ou abre a que já está vinculada a ela. */
export default function StepCapture({
  step,
  assessmentId,
  disabled,
  saving,
  onBeforeLeave,
  onOpen,
}: {
  step: ProtocolStep;
  assessmentId: string;
  disabled: boolean;
  saving: boolean;
  /** Salva o que falta. A captura só abre se der certo. */
  onBeforeLeave: () => Promise<boolean>;
  onOpen: (id: string) => void;
}) {
  const [movement, setMovement] = useState(
    step.definition.movements?.[0] || "",
  );
  const [side, setSide] = useState<NonNullable<CaptureStart["side"]>>("right");
  const movements = useApiQuery({
    ...queries.romMovements(),
    enabled: step.definition.kind === "rom",
  });
  const starting = useApiAction();
  const busy = saving || starting.busy;
  const done = disabled;
  async function capture() {
    if (!(await onBeforeLeave())) return;
    await starting.run(async () => {
      const started = await kinua.captureStep(assessmentId, step.step_key, {
        side,
        movement: step.definition.kind === "rom" ? movement : null,
      });
      onOpen(started.assessment_id);
    });
  }
  return (
    <div className="info-box">
      {step.child ? (
        <>
          <p>
            Captura vinculada ·{" "}
            {step.child.status === "completed"
              ? "Concluída"
              : "Aguardando análise ou revisão"}
          </p>
          <Button
            variant="secondary"

            disabled={busy}
            onClick={async () => {
              if (await onBeforeLeave()) onOpen(step.child_assessment_id!);
            }}
          >
            Abrir captura e resultados
          </Button>
        </>
      ) : (
        <>
          <div className="form-grid">
            {step.definition.kind === "rom" && (
              <SelectField
                label="Movimento ROM"
                disabled={done || busy}
                value={movement}
                onChange={(e) => setMovement(e.target.value)}
              >
                {movements.data
                  ?.filter((m) =>
                    step.definition.movements?.includes(m.movement),
                  )
                  .map((m) => (
                    <option key={m.movement} value={m.movement}>
                      {m.name}
                    </option>
                  ))}
              </SelectField>
            )}
            <SelectField
              label="Lado da captura"
              disabled={done || busy}
              value={side}
              onChange={(e) => setSide(e.target.value as typeof side)}
            >
              {Object.entries(sideLabels).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </SelectField>
          </div>
          <Button disabled={done || busy} onClick={capture}>
            Iniciar captura da etapa
          </Button>
        </>
      )}
      <ErrorMessage message={starting.error || movements.error} />
    </div>
  );
}
