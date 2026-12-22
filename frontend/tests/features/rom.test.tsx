// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import type { Analysis, ROMHistoryRecord } from "@/engines/api/types";
import { ApiError } from "@/engines/http/errors";
import ROMHistory from "@/features/rom/ROMHistory";
import ROMLauncher from "@/features/rom/ROMLauncher";
import ROMSummary from "@/features/rom/ROMSummary";
import { movement, videoAnalysis } from "./fixtures";
import { button, click, patient, renderScreen, type } from "./setup";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const onOpen = vi.fn();
const record: ROMHistoryRecord = {
  id: "r1",
  analysis_id: "an2",
  assessment_id: "a1",
  movement: "knee_flexion",
  side: "right",
  minimum: 5,
  maximum: 100,
  excursion: 95,
  peak_value: 100,
  peak_frame_index: 6,
  peak_timestamp_ms: 1000,
  confidence: 0.9,
  details: { valid_samples: 9, total_samples: 10, peak_index: 1 },
  created_at: "2026-11-01T12:00:00",
  view: "lateral_right",
  provider_version: "pose-1",
  engine_version: "rom-1",
  fps: 5,
  review_state: "professional_confirmed",
};
const points = () => screen.queryAllByRole("button", { name: /^Abrir ROM \d/ });

beforeEach(() => {
  onOpen.mockClear();
  vi.spyOn(kinua, "romMovements").mockResolvedValue([
    movement,
    {
      ...movement,
      movement: "shoulder_abduction",
      name: "Abdução do ombro",
      plane: "frontal",
      direction: -1,
    },
  ]);
});

describe("histórico", () => {
  it("compara só medidas confirmadas e feitas do mesmo jeito", async () => {
    vi.spyOn(kinua, "patientROM").mockResolvedValue([
      record,
      { ...record, id: "r2", peak_value: 70, engine_version: "rom-0" },
      { ...record, id: "r3", peak_value: 80, review_state: "needs_review" },
      { ...record, id: "r4", peak_value: 90, side: "left" },
      { ...record, id: "r5", peak_value: 112.5, assessment_id: "a5" },
    ]);
    renderScreen(<ROMHistory patientId="p1" onOpen={onOpen} />);
    await waitFor(() => expect(points()).toHaveLength(2));
    // A tabela mostra todas do lado; o gráfico, só as comparáveis.
    expect(screen.getAllByText("Abrir ROM")).toHaveLength(4);
    expect(screen.getByText("12.5°")).toBeTruthy();
    fireEvent.keyDown(points()[1], { key: "Enter" });
    expect(onOpen).toHaveBeenLastCalledWith("a5");
    fireEvent.keyDown(points()[0], { key: "Tab" });
    expect(onOpen).toHaveBeenCalledTimes(1);
    type("Lado no histórico", "left");
    expect(points()).toHaveLength(1);
  });

  it("só diz que não há medidas depois de receber a resposta", async () => {
    let answer: (rows: ROMHistoryRecord[]) => void = () => {};
    vi.spyOn(kinua, "patientROM").mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    renderScreen(<ROMHistory patientId="p1" onOpen={onOpen} />);
    await screen.findByText("Flexão do joelho");
    expect(screen.queryByText("Ainda sem medidas ROM")).toBeNull();
    answer([]);
    expect(await screen.findByText("Ainda sem medidas ROM")).toBeTruthy();
  });
});

describe("início", () => {
  const open = () => {
    vi.spyOn(kinua, "searchPatients").mockResolvedValue({
      items: [patient],
      total: 1,
    });
    vi.spyOn(kinua, "patientROM").mockResolvedValue([]);
    renderScreen(<ROMLauncher onOpen={onOpen} />);
    return screen.findByText("Abdução do ombro");
  };

  it("os dois lados juntos só no plano frontal; trocar o movimento volta ao direito", async () => {
    const start = vi
      .spyOn(kinua, "startROM")
      .mockResolvedValue({ assessment_id: "nova" });
    await open();
    const sides = () =>
      screen.getByLabelText<HTMLSelectElement>("Lado do ROM").options.length;
    type("Articulação e movimento", "shoulder_abduction");
    expect(sides()).toBe(3);
    expect(screen.getByText(/Hiperextensão não é distinguida/)).toBeTruthy();
    type("Lado do ROM", "bilateral");
    type("Articulação e movimento", "knee_flexion");
    expect(sides()).toBe(2);
    expect(screen.getByText(/quadril → joelho → tornozelo/)).toBeTruthy();
    click("Iniciar avaliação ROM");
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith("nova"));
    expect(start.mock.calls[0][0]).toEqual({
      patient_id: "p1",
      movement: "knee_flexion",
      side: "right",
    });
  });

  it("recusa do servidor aparece e o botão volta", async () => {
    vi.spyOn(kinua, "startROM").mockRejectedValue(
      new ApiError("Sem permissão.", 403),
    );
    await open();
    type("Articulação e movimento", "knee_flexion");
    click("Iniciar avaliação ROM");
    await screen.findByText("Sem permissão.");
    expect(button("Iniciar avaliação ROM").disabled).toBe(false);
    expect(onOpen).not.toHaveBeenCalled();
  });
});

it("resumo mostra pico, diferença entre os lados e leva ao quadro do pico", () => {
  const frames = videoAnalysis.frames.map((f, i) => ({
    ...f,
    measurements: { values: { right_rom: 50 + i, left_rom: i ? null : 42 } },
  }));
  const analysis: Analysis = {
    ...videoAnalysis,
    frames,
    motion: { ...videoAnalysis.motion, rom: movement },
    rom_measurements: [record, { ...record, id: "r2", side: "left" }],
  };
  const onSelect = vi.fn();
  const view = renderScreen(
    <ROMSummary analysis={analysis} frame={0} onSelect={onSelect} />,
  );
  expect(screen.getByText("8.0°")).toBeTruthy();
  expect(screen.getAllByText("9/10")).toHaveLength(2);
  fireEvent.click(screen.getAllByText("Ver pico · frame 6")[0]);
  expect(onSelect).toHaveBeenCalledWith(1);
  view.unmount();
  renderScreen(
    <ROMSummary analysis={analysis} frame={1} onSelect={onSelect} />,
  );
  expect(screen.getByText("Indisponível")).toBeTruthy();
});
