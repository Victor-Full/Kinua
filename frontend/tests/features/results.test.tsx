// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import type { Assessment, Finding } from "@/engines/api/types";
import { ApiError } from "@/engines/http/errors";
import { downloadReport } from "@/engines/media/download";
import FindingReview from "@/features/assessments/results/FindingReview";
import InterpretationForm from "@/features/assessments/results/InterpretationForm";
import { useInterpretation } from "@/features/assessments/results/useInterpretation";
import { renderScreen } from "./setup";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/engines/media/download", () => ({ downloadReport: vi.fn() }));

const assessment = {
  id: "a1",
  status: "review",
  notes: "Antes",
  conclusion: "",
} as Assessment;
const finding = {
  id: "f1",
  description: "Joelho: medida de teste",
  state: "needs_review",
  region: "knee",
  confidence: 0.9,
  explanation: { reason: "Motivo", related_factors: [], suggested_tests: [] },
  reviews: [],
} as Finding;

const pending = (text: string) =>
  waitFor(() => expect(screen.getByText(text)).toBeTruthy());
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function Interpretation({
  value = assessment,
  onChanged = () => {},
}: {
  value?: Assessment;
  onChanged?: (assessment: Assessment) => void;
}) {
  const form = useInterpretation(value, onChanged);
  return (
    <>
      <InterpretationForm form={form} loadError="" />
      <button onClick={form.report}>Relatório</button>
    </>
  );
}

it("salva as observações com o texto que a tela abriu e libera a saída", async () => {
  const saved = { ...assessment, notes: "Depois" };
  const update = vi.spyOn(kinua, "updateAssessment").mockResolvedValue(saved);
  const onChanged = vi.fn();
  renderScreen(<Interpretation onChanged={onChanged} />);
  type("Observações", "Depois");
  await pending("pendente");
  fireEvent.click(screen.getByText("Relatório"));
  await pending("Salve as observações antes de gerar o relatório.");
  expect(downloadReport).not.toHaveBeenCalled();

  fireEvent.click(screen.getByText("Salvar observações"));
  await pending("Observações salvas.");
  await pending("salvo");
  expect(onChanged).toHaveBeenCalledWith(saved);
  expect(update).toHaveBeenCalledWith("a1", {
    notes: "Depois",
    conclusion: "",
    expected_notes: "Antes",
    expected_conclusion: "",
    status: "review",
  });
  fireEvent.click(screen.getByText("Relatório"));
  await waitFor(() =>
    expect(downloadReport).toHaveBeenCalledWith("a1", "avaliacao"),
  );
});

it("se outra pessoa salvou antes, avisa e mantém o texto pendente", async () => {
  vi.spyOn(kinua, "updateAssessment").mockRejectedValue(
    new ApiError("A avaliação foi alterada.", 409),
  );
  renderScreen(<Interpretation />);
  type("Conclusão profissional", "Minha conclusão");
  fireEvent.click(screen.getByText("Concluir avaliação"));
  await pending("A avaliação foi alterada.");
  await pending("pendente");
  expect(
    screen.getByLabelText<HTMLTextAreaElement>("Conclusão profissional").value,
  ).toBe("Minha conclusão");
});

it("avaliação concluída não pode ser editada", () => {
  renderScreen(
    <Interpretation value={{ ...assessment, status: "completed" }} />,
  );
  expect(screen.getByLabelText("Observações")).toHaveProperty("disabled", true);
  expect(screen.getByText("Salvar observações")).toHaveProperty(
    "disabled",
    true,
  );
});

it.each([
  ["Confirmar medida", "professional_confirmed"],
  ["Descartar", "professional_rejected"],
  ["Reabrir revisão", "needs_review"],
])("revisão: %s envia a observação e limpa o campo", async (button, state) => {
  const review = vi
    .spyOn(kinua, "reviewFinding")
    .mockResolvedValue(undefined as never);
  const onReviewed = vi.fn(async () => {});
  renderScreen(
    <FindingReview
      finding={finding}
      disabled={false}
      onReviewed={onReviewed}
    />,
  );
  type("Observação do fisioterapeuta", "Conferido");
  await pending("pendente");
  fireEvent.click(screen.getByText(button));
  await waitFor(() => expect(onReviewed).toHaveBeenCalled());
  expect(review).toHaveBeenCalledWith("f1", { state, note: "Conferido" });
  await pending("salvo");
});

it("revisão que falha mantém a observação", async () => {
  vi.spyOn(kinua, "reviewFinding").mockRejectedValue(
    new ApiError("Falhou.", 500),
  );
  renderScreen(
    <FindingReview finding={finding} disabled={false} onReviewed={vi.fn()} />,
  );
  type("Observação do fisioterapeuta", "Conferido");
  fireEvent.click(screen.getByText("Confirmar medida"));
  await pending("Falhou.");
  await pending("pendente");
});
