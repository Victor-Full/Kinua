"use client";
import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { kinua } from "@/engines/api/endpoints";
import type { ProtocolRun, ProtocolStep } from "@/engines/api/types";
import { formatDateTime } from "@/engines/domain/formatters";
import { useAutosave } from "@/shared/hooks/useAutosave";
import { useUnsavedGuard } from "@/shared/providers/UnsavedChanges";
import { Button } from "@/shared/ui/Button";
import { ErrorMessage, Warning } from "@/shared/ui/feedback";
import { SelectField, TextAreaField } from "@/shared/ui/Field";
import StepCapture from "./StepCapture";

type Draft = Pick<ProtocolStep, "state" | "result" | "note">;

/** Permite ao roteiro salvar a etapa antes de trocar de tela. */
export type StepEditorHandle = { flush: () => Promise<boolean> };

/** Use com `key={step.id}`: cada etapa tem o próprio salvamento automático. */
export default function StepEditor({
  step,
  assessmentId,
  done,
  onSaved,
  onOpen,
  ref,
}: {
  step: ProtocolStep;
  assessmentId: string;
  done: boolean;
  onSaved: (run: ProtocolRun) => void;
  onOpen: (id: string) => void;
  ref: Ref<StepEditorHandle>;
}) {
  const [draft, setDraft] = useState<Draft>({
    state: step.state,
    result: step.result,
    note: step.note,
  });
  const [savedOnce, setSavedOnce] = useState(false);
  // Versão que o servidor conhece: ele recusa se outra pessoa salvou depois.
  const revision = useRef(step.revision);
  const { dirty, busy, error, flush } = useAutosave({
    value: draft,
    enabled: !done,
    write: async (value) => {
      const run = await kinua.saveStep(assessmentId, step.step_key, {
        ...value,
        revision: revision.current,
      });
      revision.current = run.steps.find((s) => s.id === step.id)!.revision;
      setSavedOnce(true);
      onSaved(run);
    },
  });
  useUnsavedGuard(dirty);
  useImperativeHandle(ref, () => ({ flush }), [flush]);
  const change = (part: Partial<Draft>) =>
    setDraft((current) => ({ ...current, ...part }));
  let status = savedOnce ? "Alterações salvas" : "Etapa carregada";
  if (dirty) status = "Alterações não salvas";
  if (busy) status = "Salvando…";
  return (
    <section className="panel step-editor">
      <span className="eyebrow">ETAPA DO PROTOCOLO</span>
      <h2>{step.definition.name}</h2>
      <p className="muted">{step.definition.instructions}</p>
      {!step.definition.available && (
        <Warning>
          Módulo fora desta rodada. Esta etapa não pode ser marcada como
          realizada.
        </Warning>
      )}
      {step.definition.kind === "manual" && (
        <p className="small muted">
          Registro textual do profissional. Não é uma análise automatizada.
        </p>
      )}
      {(step.definition.kind === "capture" ||
        step.definition.kind === "rom") && (
        <StepCapture
          step={step}
          assessmentId={assessmentId}
          disabled={done}
          saving={busy}
          onBeforeLeave={flush}
          onOpen={onOpen}
        />
      )}
      <SelectField
        label="Estado da etapa"
        value={draft.state}
        disabled={done || busy}
        onChange={(e) => change({ state: e.target.value as Draft["state"] })}
      >
        <option value="not_started">Não iniciada</option>
        {step.definition.available && (
          <>
            <option value="in_progress">Em andamento</option>
            <option value="completed">Concluída</option>
          </>
        )}
        {step.definition.optional && (
          <option value="skipped">Ignorada com justificativa</option>
        )}
      </SelectField>
      <TextAreaField
        label="Resultado da etapa"
        value={draft.result}
        onChange={(e) => change({ result: e.target.value })}
        disabled={done || !step.definition.available}
        maxLength={20000}
      />
      <TextAreaField
        label="Observação / justificativa"
        value={draft.note}
        onChange={(e) => change({ note: e.target.value })}
        disabled={done}
        maxLength={10000}
      />
      <div className="button-row">
        <Button disabled={done || busy} onClick={() => flush()}>
          Salvar etapa
        </Button>
        <span className="small muted" role="status">
          {status}
        </span>
      </div>
      <ErrorMessage
        message={error}
        action={
          <Button variant="text" onClick={() => flush()}>
            Tentar salvar novamente
          </Button>
        }
      />
      {step.started_at && (
        <p className="small muted">
          Iniciada em {formatDateTime(step.started_at)}
        </p>
      )}
      {step.completed_at && (
        <p className="small muted">
          Concluída em {formatDateTime(step.completed_at)}
        </p>
      )}
    </section>
  );
}
