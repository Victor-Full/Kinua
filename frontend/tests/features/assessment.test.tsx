// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import type {
  Assessment,
  Comparison as Result,
  Finding,
} from "@/engines/api/types";
import { ApiError } from "@/engines/http/errors";
import { downloadReport } from "@/engines/media/download";
import AssessmentView from "@/features/assessments/AssessmentView";
import Comparison from "@/features/assessments/Comparison";
import Results from "@/features/assessments/results/Results";
import { drawSkeleton } from "@/vision/draw";
import {
  assessment,
  photoAnalysis,
  protocolRun,
  step,
  videoAnalysis,
} from "./fixtures";
import { button, click, patient, renderScreen, type } from "./setup";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/engines/media/download", () => ({ downloadReport: vi.fn() }));
vi.mock("@/vision/draw", () => ({ drawSkeleton: vi.fn() }));
vi.mock("@/engines/media/detector", async (original) => ({
  ...(await original<typeof import("@/engines/media/detector")>()),
  prefetchDetector: vi.fn(),
}));

const finding = (id: string, region: string, sample?: number): Finding => ({
  id,
  description: "Registro " + id,
  state: "needs_review",
  region,
  confidence: 0.9,
  explanation: {
    reason: "Motivo",
    sample_index: sample,
    related_factors: [],
    suggested_tests: [],
  },
  reviews: [],
});

beforeEach(() => {
  router.push.mockClear();
  vi.mocked(downloadReport).mockClear();
  Element.prototype.scrollIntoView = vi.fn();
});

describe("resultados", () => {
  const open = (analyses: Assessment["analyses"]) =>
    renderScreen(
      <Results assessment={{ ...assessment, analyses }} onChanged={() => {}} />,
    );

  it("sem captura, orienta", () => {
    open([]);
    expect(screen.getByText("Nenhuma captura analisada")).toBeTruthy();
  });

  it("foto: mostra o que foi medido e o motivo do que não foi", () => {
    open([photoAnalysis]);
    const rows = document.querySelectorAll(".measurement");
    expect(rows[0].textContent).toContain("12.3°");
    expect(rows[1].textContent).toContain("Joelho encoberto");
    expect(rows[1].textContent).toContain("Não mensurável");
    expect(screen.getByText("Pouca luz.")).toBeTruthy();
    expect(screen.getByAltText("Captura: Anterior")).toBeTruthy();
  });

  it("vídeo: quadro, medida, velocidade e diferença entre os lados andam juntos", () => {
    open([photoAnalysis, videoAnalysis]);
    type("Captura", "1");
    const card = () => document.querySelector(".phase-card")!.textContent;
    expect(card()).toContain("Inicial10.0 °");
    expect(screen.getByText(/1 ciclos completos/)).toBeTruthy();
    expect(screen.getByText(/indisponível nesta amostra/)).toBeTruthy();
    click(/^Maior amplitude/);
    expect(card()).toContain("Descida30.0 °");
    expect(document.querySelector("video")!.currentTime).toBe(1);
    expect(screen.getByText(/5.00 °\/s/)).toBeTruthy();
    expect(screen.getByText(/Diferença D − E/).textContent).toContain("6.00 °");
    // No lado esquerdo, a conta continua sendo direito menos esquerdo.
    type("Parâmetro", "left_knee");
    expect(screen.getByText(/Diferença D − E/).textContent).toContain("6.00 °");
    type("Parâmetro", "right_knee");
    type("Frame da análise", "2");
    expect(card()).toContain("Medida indisponível neste frame");
  });

  it("o vídeo em reprodução leva a tela ao quadro mais próximo", () => {
    open([videoAnalysis]);
    const video = document.querySelector("video")!;
    video.currentTime = 1.1;
    fireEvent.timeUpdate(video);
    expect(document.querySelector(".phase-card")!.textContent).toContain(
      "Frame 6",
    );
    expect(vi.mocked(drawSkeleton)).toHaveBeenCalled();
    // Acompanhar não pode puxar o vídeo de volta.
    expect(video.currentTime).toBe(1.1);
  });

  it("vídeo longo busca os quadros à parte", async () => {
    const series = vi
      .spyOn(kinua, "analysisSeries")
      .mockResolvedValue(videoAnalysis.frames);
    open([{ ...videoAnalysis, series_deferred: true, frames: [] }]);
    expect(screen.getByText("Carregando série temporal…")).toBeTruthy();
    await screen.findByLabelText("Frame da análise");
    expect(series).toHaveBeenCalledWith("an2");
  });

  it("filtra os registros por região e leva ao instante do vídeo", () => {
    open([
      {
        ...videoAnalysis,
        findings: [finding("joelho", "knee", 1), finding("tronco", "trunk")],
      },
    ]);
    expect(screen.getByText("2 a revisar")).toBeTruthy();
    click(/^Joelhos/);
    expect(screen.queryByText("Registro tronco")).toBeNull();
    fireEvent.click(screen.getByText(/^Ver instante/));
    expect(document.querySelector(".phase-card")!.textContent).toContain(
      "Frame 6",
    );
  });
});

describe("avaliação aberta", () => {
  const open = (part: Partial<Assessment> = {}) => {
    vi.spyOn(kinua, "patient").mockResolvedValue(patient);
    vi.spyOn(kinua, "assessment").mockResolvedValue({ ...assessment, ...part });
    renderScreen(<AssessmentView id="a1" />);
  };

  it("sem análise começa na captura; com análise, nos resultados", async () => {
    open();
    await screen.findByText("CAPTURA GUIADA");
    click(/^02 Medidas/);
    expect(screen.getByText("Nenhuma captura analisada")).toBeTruthy();
    click("Histórico");
    expect(router.push).toHaveBeenCalledWith("/pacientes/p1");
  });

  it("concluída não oferece captura", async () => {
    open({ status: "completed", analyses: [photoAnalysis] });
    await screen.findByText("Resultados da avaliação");
    expect(screen.queryByText("01 Captura")).toBeNull();
  });

  it("observação pendente segura a troca de aba", async () => {
    open({ analyses: [photoAnalysis] });
    await screen.findByText("Resultados da avaliação");
    type("Observações", "Texto");
    await waitFor(() => expect(button("01 Captura").disabled).toBe(true));
    expect(button("Histórico").disabled).toBe(true);
  });

  it("captura de um protocolo tem o caminho de volta", async () => {
    open({ protocol_parent_id: "pai" });
    fireEvent.click(await screen.findByText("Voltar ao protocolo"));
    expect(router.push).toHaveBeenCalledWith("/avaliacoes/pai");
  });

  it("protocolo abre o roteiro", async () => {
    open({ assessment_protocol: protocolRun([step("um")]) });
    expect(
      await screen.findByRole("heading", { name: "Etapa um" }),
    ).toBeTruthy();
  });

  it("falha ao abrir permite tentar de novo", async () => {
    vi.spyOn(kinua, "patient").mockResolvedValue(patient);
    vi.spyOn(kinua, "assessment")
      .mockRejectedValueOnce(new ApiError("Fora do ar.", 500))
      .mockResolvedValue(assessment);
    renderScreen(<AssessmentView id="a1" />);
    await screen.findByText("Fora do ar.");
    click("Tentar de novo");
    await screen.findByText("CAPTURA GUIADA");
  });
});

describe("comparação", () => {
  const first = { ...assessment, analyses: [photoAnalysis] };
  const second = { ...assessment, id: "a2", analyses: [videoAnalysis] };
  const compared: Result = {
    comparable: true,
    reasons: [],
    notice: "Mesma vista.",
    measurements: [
      {
        key: "k",
        label: "Joelho",
        unit: "°",
        a: 10,
        b: 12.5,
        difference: 2.5,
        reason: null,
        statistic: "instant",
      },
      {
        key: "q",
        label: "Quadril",
        unit: "°",
        a: null,
        b: 3,
        difference: null,
        reason: "Sem medida em A",
        statistic: "mean",
      },
    ],
  };
  async function choose() {
    vi.spyOn(kinua, "assessment").mockImplementation(async (id) =>
      id === "a1" ? first : second,
    );
    renderScreen(<Comparison history={[first, second]} />);
    click("Selecionar capturas");
    await screen.findByLabelText("Avaliação A");
    expect(button("Comparar medidas").disabled).toBe(true);
    type("Avaliação A", "an1");
    type("Avaliação B", "an2");
    click("Comparar medidas");
  }

  it("precisa de duas avaliações", () => {
    renderScreen(<Comparison history={[first]} />);
    expect(button("Selecionar capturas").disabled).toBe(true);
  });

  it("mostra a diferença com sinal e baixa o PDF do par escolhido", async () => {
    const compare = vi.spyOn(kinua, "compare").mockResolvedValue(compared);
    await choose();
    await screen.findByText("+2.50 °");
    expect(screen.getByText("Sem medida em A")).toBeTruthy();
    expect(compare).toHaveBeenCalledWith("an1", "an2");
    click("Baixar PDF de evolução");
    await waitFor(() =>
      expect(downloadReport).toHaveBeenCalledWith("a2", "evolucao", {
        compare_to: "an1",
        analysis_id: "an2",
      }),
    );
    // Trocar uma das capturas apaga o resultado da anterior.
    type("Avaliação A", "an2");
    expect(screen.queryByText("+2.50 °")).toBeNull();
  });

  it("explica quando as capturas não são comparáveis", async () => {
    vi.spyOn(kinua, "compare").mockResolvedValue({
      ...compared,
      comparable: false,
      reasons: ["vista", "modelo"],
    });
    await choose();
    await screen.findByText(/diferenças em vista, modelo/);
  });
});
