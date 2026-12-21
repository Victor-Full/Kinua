import { Button } from "@/shared/ui/Button";
import { ErrorMessage } from "@/shared/ui/feedback";
import { TextAreaField } from "@/shared/ui/Field";
import type { Interpretation } from "./useInterpretation";

export default function InterpretationForm({
  form,
  loadError,
}: {
  form: Interpretation;
  loadError: string;
}) {
  return (
    <section className="panel form-panel">
      <h2>Interpretação do fisioterapeuta</h2>
      <TextAreaField
        label="Observações"
        value={form.notes}
        onChange={(e) => form.setNotes(e.target.value)}
        disabled={form.done}
        maxLength={20000}
      />
      <TextAreaField
        label="Conclusão profissional"
        value={form.conclusion}
        onChange={(e) => form.setConclusion(e.target.value)}
        disabled={form.done}
        maxLength={20000}
      />
      <div className="button-row">
        <Button
          disabled={form.busy || form.done}
          onClick={() => form.save(false)}
        >
          Salvar observações
        </Button>
        <Button
          variant="secondary"

          disabled={form.busy || form.done}
          onClick={() => form.save(true)}
        >
          Concluir avaliação
        </Button>
      </div>
      <p role="status" className="success">
        {form.message}
      </p>
      <ErrorMessage message={form.error || loadError} />
    </section>
  );
}
