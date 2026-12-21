"use client";
import { useRef, useState } from "react";
import { kinua } from "@/engines/api/endpoints";
import type { Assessment, ProtocolStep } from "@/engines/api/types";
import { downloadReport } from "@/engines/media/download";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { useAutosave } from "@/shared/hooks/useAutosave";
import { useUnsavedGuard } from "@/shared/providers/UnsavedChanges";
import { Button } from "@/shared/ui/Button";
import { ProgressBar } from "@/shared/ui/feedback";
import ProtocolConclusion from "./ProtocolConclusion";
import StepEditor, { type StepEditorHandle } from "./StepEditor";
import StepList from "./StepList";

const isResolved = (step: ProtocolStep) =>
  step.state === "completed" || step.state === "skipped";

/** Roteiro guiado: etapas, progresso e conclusão, com salvamento automático. */
export default function ProtocolWorkspace({
  assessment,
  onOpen,
  onChanged,
}: {
  assessment: Assessment;
  onOpen: (id: string) => void;
  onChanged: (a: Assessment) => void;
}) {
  const [run, setRun] = useState(assessment.assessment_protocol!);
  // Retoma na primeira etapa que falta.
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      run.steps.findIndex((step) => !isResolved(step)),
    ),
  );
  const [conclusion, setConclusion] = useState(assessment.conclusion);
  const { run: act, busy, error } = useApiAction();
  const editor = useRef<StepEditorHandle>(null);
  const serverConclusion = useRef(assessment.conclusion);
  const done = assessment.status === "completed";
  const count = run.steps.filter(isResolved).length;

  const saved = useAutosave({
    value: conclusion,
    enabled: !done,
    write: async (value) => {
      await kinua.updateAssessment(assessment.id, {
        conclusion: value,
        expected_conclusion: serverConclusion.current,
      });
      // O servidor guarda sem os espaços das pontas.
      serverConclusion.current = value.trim();
    },
  });
  useUnsavedGuard(saved.dirty);

  const saveStep = async () => (await editor.current?.flush()) ?? true;
  const saveAll = async () => (await saveStep()) && (await saved.flush());

  async function move(next: number) {
    if (await saveStep()) setIndex(next);
  }
  async function report() {
    if (!(await saveAll())) return;
    await act(() => downloadReport(assessment.id, "protocolo"));
  }
  async function finish() {
    if (!(await saveAll())) return;
    await act(async () => {
      await kinua.completeProtocol(assessment.id, conclusion);
      onChanged(await kinua.assessment(assessment.id));
    });
  }
  return (
    <>
      <div className="section-heading">
        <div>
          <span className="eyebrow">
            KINUA ASSESSMENT PROTOCOLS · {run.snapshot.version}
          </span>
          <h2>{run.snapshot.name}</h2>
          <p className="muted">
            {count} de {run.steps.length} etapas concluídas ou justificadas
          </p>
        </div>
        <Button variant="secondary" disabled={busy} onClick={report}>
          Baixar relatório do protocolo
        </Button>
      </div>
      <ProgressBar
        value={count / run.steps.length}
        label="Progresso do protocolo"
      />
      <div className="protocol-workspace">
        <StepList steps={run.steps} current={index} onSelect={move} />
        <StepEditor
          key={run.steps[index].id}
          ref={editor}
          step={run.steps[index]}
          assessmentId={assessment.id}
          done={done}
          onSaved={setRun}
          onOpen={async (id) => {
            if (await saved.flush()) onOpen(id);
          }}
        />
      </div>
      <div className="button-row">
        <Button
          variant="secondary"

          disabled={index === 0}
          onClick={() => move(index - 1)}
        >
          Etapa anterior
        </Button>
        <Button
          disabled={index === run.steps.length - 1}
          onClick={() => move(index + 1)}
        >
          Próxima etapa
        </Button>
      </div>
      <ProtocolConclusion
        conclusion={conclusion}
        onChange={setConclusion}
        onFinish={finish}
        done={done}
        busy={busy}
        error={error || saved.error}
      />
    </>
  );
}
