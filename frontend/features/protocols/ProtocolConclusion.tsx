import { Button } from "@/shared/ui/Button";
import { ErrorMessage } from "@/shared/ui/feedback";
import { TextAreaField } from "@/shared/ui/Field";

export default function ProtocolConclusion({
  conclusion,
  onChange,
  onFinish,
  done,
  busy,
  error,
}: {
  conclusion: string;
  onChange: (conclusion: string) => void;
  onFinish: () => void;
  done: boolean;
  busy: boolean;
  error: string;
}) {
  return (
    <section className="panel protocol-conclusion">
      <h3>Conclusão do roteiro</h3>
      <TextAreaField
        label="Conclusão do protocolo"
        value={conclusion}
        onChange={(e) => onChange(e.target.value)}
        disabled={done}
        maxLength={20000}
      />
      <Button onClick={onFinish} disabled={done || busy || !conclusion}>
        {done ? "Protocolo concluído" : "Concluir protocolo"}
      </Button>
      <p className="small muted">
        A conclusão exige todas as etapas concluídas ou justificadas e a revisão
        das capturas vinculadas.
      </p>
      <ErrorMessage message={error} />
    </section>
  );
}
