// @vitest-environment happy-dom
import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import type { ProtocolStep, StepUpdate } from "@/engines/api/types";
import { ApiError } from "@/engines/http/errors";
import { downloadReport } from "@/engines/media/download";
import ProtocolCatalog from "@/features/protocols/ProtocolCatalog";
import ProtocolWorkspace from "@/features/protocols/ProtocolWorkspace";
import { assessment, movement, protocolRun, step } from "./fixtures";
import { button, click, patient, renderScreen, type } from "./setup";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/engines/media/download", () => ({ downloadReport: vi.fn() }));

const onOpen = vi.fn();
const onChanged = vi.fn();

function openRun(steps: ProtocolStep[], part = {}) {
  let current = steps;
  // O servidor devolve o roteiro inteiro com a etapa salva.
  const save = vi
    .spyOn(kinua, "saveStep")
    .mockImplementation(async (_id, key, { revision, ...body }: StepUpdate) => {
      current = current.map((s) =>
        s.step_key === key
          ? ({ ...s, ...body, revision: revision + 1 } as ProtocolStep)
          : s,
      );
      return protocolRun(current);
    });
  renderScreen(
    <ProtocolWorkspace
      assessment={{
        ...assessment,
        assessment_protocol: protocolRun(steps),
        ...part,
      }}
      onOpen={onOpen}
      onChanged={onChanged}
    />,
  );
  return save;
}

beforeEach(() => {
  onOpen.mockClear();
  onChanged.mockClear();
});

describe("roteiro", () => {
  it("retoma na primeira etapa que falta", () => {
    openRun([
      step("um", { state: "completed" }),
      step("dois", { state: "skipped" }),
      step("três"),
    ]);
    expect(screen.getByRole("heading", { name: "Etapa três" })).toBeTruthy();
    expect(screen.getByText(/^2 de 3 etapas/)).toBeTruthy();
    expect(button("Próxima etapa").disabled).toBe(true);
  });

  it("trocar de etapa salva a atual, com a versão que a tela conhece", async () => {
    const save = openRun([step("um"), step("dois")]);
    type("Resultado da etapa", "Sem dor");
    click("Próxima etapa");
    await screen.findByRole("heading", { name: "Etapa dois" });
    expect(save).toHaveBeenCalledWith("a1", "um", {
      state: "not_started",
      result: "Sem dor",
      note: "",
      revision: 1,
    });
    click("Etapa anterior");
    await screen.findByRole("heading", { name: "Etapa um" });
    expect(
      screen.getByLabelText<HTMLTextAreaElement>("Resultado da etapa").value,
    ).toBe("Sem dor");
    type("Resultado da etapa", "Com dor");
    click("Salvar etapa");
    await waitFor(() =>
      expect(save.mock.lastCall?.[2]).toMatchObject({ revision: 2 }),
    );
  });

  it("se não salvar, fica na etapa e oferece tentar de novo", async () => {
    const save = openRun([step("um"), step("dois")]);
    save.mockRejectedValueOnce(new ApiError("Outra pessoa salvou.", 409));
    type("Resultado da etapa", "Sem dor");
    click("Próxima etapa");
    await screen.findByText("Outra pessoa salvou.");
    expect(screen.getByRole("heading", { name: "Etapa um" })).toBeTruthy();
    expect(screen.getByText("pendente")).toBeTruthy();
    click("Tentar salvar novamente");
    await screen.findByText("Alterações salvas");
    expect(screen.getByText("salvo")).toBeTruthy();
  });

  it("etapa indisponível não pode ser concluída; opcional pode ser ignorada", () => {
    openRun([step("um", { definition: { available: false, optional: true } })]);
    expect(screen.getByText(/Módulo fora desta rodada/)).toBeTruthy();
    const options = [
      ...screen.getByLabelText<HTMLSelectElement>("Estado da etapa").options,
    ].map((o) => o.value);
    expect(options).toEqual(["not_started", "skipped"]);
  });

  it("concluir salva a conclusão antes e recarrega a avaliação", async () => {
    const order: string[] = [];
    const update = vi
      .spyOn(kinua, "updateAssessment")
      .mockImplementation(async () => {
        order.push("salva");
        return assessment;
      });
    vi.spyOn(kinua, "completeProtocol").mockImplementation(async () => {
      order.push("conclui");
    });
    const done = { ...assessment, status: "completed" };
    vi.spyOn(kinua, "assessment").mockResolvedValue(done);
    openRun([step("um", { state: "completed" })]);
    expect(button("Concluir protocolo").disabled).toBe(true);
    type("Conclusão do protocolo", "Alta");
    click("Concluir protocolo");
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(done));
    expect(order).toEqual(["salva", "conclui"]);
    expect(update).toHaveBeenCalledWith("a1", {
      conclusion: "Alta",
      expected_conclusion: "",
    });
  });

  it("relatório não sai com texto que o servidor recusou", async () => {
    vi.spyOn(kinua, "updateAssessment").mockRejectedValue(
      new ApiError("Falhou.", 500),
    );
    openRun([step("um")]);
    type("Conclusão do protocolo", "Alta");
    click("Baixar relatório do protocolo");
    await screen.findByText("Falhou.");
    expect(downloadReport).not.toHaveBeenCalled();
    vi.mocked(kinua.updateAssessment).mockResolvedValue(assessment);
    click("Baixar relatório do protocolo");
    await waitFor(() =>
      expect(downloadReport).toHaveBeenCalledWith("a1", "protocolo"),
    );
  });

  it("protocolo concluído fica só para leitura", () => {
    openRun([step("um", { state: "completed" })], { status: "completed" });
    expect(button("Protocolo concluído").disabled).toBe(true);
    expect(button("Salvar etapa").disabled).toBe(true);
    expect(screen.getByLabelText("Resultado da etapa")).toHaveProperty(
      "disabled",
      true,
    );
  });
});

describe("captura da etapa", () => {
  it("de ROM: mostra só os movimentos da etapa e abre a avaliação criada", async () => {
    vi.spyOn(kinua, "romMovements").mockResolvedValue([
      movement,
      { ...movement, movement: "hip_flexion", name: "Flexão do quadril" },
    ]);
    const capture = vi
      .spyOn(kinua, "captureStep")
      .mockResolvedValue({ assessment_id: "filha" });
    openRun([
      step("rom", { definition: { kind: "rom", movements: ["knee_flexion"] } }),
    ]);
    await screen.findByText("Flexão do joelho");
    expect(screen.queryByText("Flexão do quadril")).toBeNull();
    type("Lado da captura", "left");
    click("Iniciar captura da etapa");
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith("filha"));
    expect(capture).toHaveBeenCalledWith("a1", "rom", {
      side: "left",
      movement: "knee_flexion",
    });
  });

  it("não abre a captura se a etapa não pôde ser salva", async () => {
    const capture = vi.spyOn(kinua, "captureStep");
    const save = openRun([step("foto", { definition: { kind: "capture" } })]);
    save.mockRejectedValue(new ApiError("Sem conexão.", 500));
    type("Observação / justificativa", "Texto");
    click("Iniciar captura da etapa");
    await screen.findByText("Sem conexão.");
    expect(capture).not.toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("já vinculada: abre a mesma captura", async () => {
    openRun([
      step("foto", {
        definition: { kind: "capture" },
        child_assessment_id: "filha",
        child: { id: "filha", status: "review" },
      }),
    ]);
    expect(screen.getByText(/Aguardando análise ou revisão/)).toBeTruthy();
    click("Abrir captura e resultados");
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith("filha"));
  });
});

describe("catálogo", () => {
  const version = (id: string, name: string, category_id: string) => ({
    id,
    version: "1.0",
    protocol: { name, category_id },
    definition: protocolRun([step("um")]).snapshot,
  });
  beforeEach(() => {
    vi.spyOn(kinua, "searchPatients").mockResolvedValue({
      items: [patient],
      total: 1,
    });
    vi.spyOn(kinua, "protocols").mockResolvedValue({
      categories: [
        { id: "c1", name: "Membro inferior" },
        { id: "c2", name: "Coluna" },
      ],
      versions: [version("v1", "Joelho", "c1"), version("v2", "Lombar", "c2")],
    });
  });

  it("filtra por região e inicia para o paciente escolhido", async () => {
    vi.spyOn(kinua, "pendingProtocols").mockResolvedValue([]);
    const start = vi
      .spyOn(kinua, "startProtocol")
      .mockResolvedValue({ assessment_id: "nova" });
    renderScreen(<ProtocolCatalog onOpen={onOpen} />);
    await screen.findByText("Lombar");
    type("Categoria", "c1");
    expect(screen.queryByText("Lombar")).toBeNull();
    click("Iniciar protocolo");
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith("nova"));
    expect(start).toHaveBeenCalledWith("p1", "v1");
    expect(screen.getByText("Nenhum roteiro pendente")).toBeTruthy();
  });

  it("retoma um protocolo em andamento", async () => {
    vi.spyOn(kinua, "pendingProtocols").mockResolvedValue([
      {
        assessment: { id: "a9", patient_id: "p1" },
        patient_name: "Paciente QA",
        name: "Joelho",
        version: "1.0",
        completed_steps: 2,
        total_steps: 5,
      },
    ]);
    renderScreen(<ProtocolCatalog onOpen={onOpen} />);
    await screen.findByText("2/5");
    click("Continuar");
    expect(onOpen).toHaveBeenCalledWith("a9");
  });
});
