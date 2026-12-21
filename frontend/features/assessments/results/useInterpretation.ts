import { useState } from "react";
import { kinua } from "@/engines/api/endpoints";
import type { Assessment } from "@/engines/api/types";
import { downloadReport } from "@/engines/media/download";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { useUnsavedGuard } from "@/shared/providers/UnsavedChanges";

export type Interpretation = ReturnType<typeof useInterpretation>;

/** Observações e conclusão do profissional, e o relatório que depende delas. */
export function useInterpretation(
  assessment: Assessment,
  onChanged: (assessment: Assessment) => void,
) {
  const [notes, setNotes] = useState(assessment.notes);
  const [conclusion, setConclusion] = useState(assessment.conclusion);
  const [message, setMessage] = useState("");
  const [baseline, setBaseline] = useState({ notes, conclusion });
  const { run, busy, error, setError } = useApiAction();
  const done = assessment.status === "completed";
  const dirty =
    !done && (notes !== baseline.notes || conclusion !== baseline.conclusion);
  useUnsavedGuard(dirty);

  function save(complete: boolean) {
    setMessage("");
    void run(async () => {
      const saved = await kinua.updateAssessment(assessment.id, {
        notes,
        conclusion,
        // O servidor recusa se outra pessoa salvou depois que a tela abriu.
        expected_notes: baseline.notes,
        expected_conclusion: baseline.conclusion,
        status: complete ? "completed" : "review",
      });
      onChanged(saved);
      setBaseline({ notes, conclusion });
      setMessage(complete ? "Avaliação concluída." : "Observações salvas.");
    });
  }

  function report() {
    if (dirty) {
      setError("Salve as observações antes de gerar o relatório.");
      return;
    }
    void run(() => downloadReport(assessment.id, "avaliacao"));
  }

  return {
    notes,
    setNotes,
    conclusion,
    setConclusion,
    message,
    busy,
    error,
    done,
    save,
    report,
  };
}
