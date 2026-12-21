import type { ProtocolStep } from "@/engines/api/types";
import { stepLabels } from "@/engines/domain/labels";
import { Button } from "@/shared/ui/Button";

const marks: Partial<Record<ProtocolStep["state"], string>> = {
  completed: "✓",
  skipped: "–",
};

export default function StepList({
  steps,
  current,
  onSelect,
}: {
  steps: ProtocolStep[];
  current: number;
  onSelect: (index: number) => void;
}) {
  return (
    <nav className="panel protocol-steps" aria-label="Etapas do protocolo">
      {steps.map((s, i) => (
        <Button
          variant={current === i ? "selected" : "ghost"}
          key={s.id}

          aria-current={current === i ? "step" : undefined}
          onClick={() => onSelect(i)}
        >
          <span>{i + 1}</span>
          <span>
            <strong>{s.definition.name}</strong>
            <small>{stepLabels[s.state]}</small>
          </span>
          <span aria-hidden="true">{marks[s.state] ?? ""}</span>
        </Button>
      ))}
    </nav>
  );
}
