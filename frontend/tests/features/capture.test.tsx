// @vitest-environment happy-dom
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { kinua } from "@/engines/api/endpoints";
import type { Assessment, ProcessingJob } from "@/engines/api/types";
import { ApiError } from "@/engines/http/errors";
import { photoFromFile, photoFromVideo } from "@/engines/media/image";
import Capture from "@/features/assessments/capture/Capture";
import { framingHint } from "@/features/assessments/capture/framing";
import VideoCapture from "@/features/assessments/capture/VideoCapture";
import type { Landmark, PoseResult } from "@/vision/types";
import { assessment, job, movement, videoAnalysis } from "./fixtures";
import { button, check, click, renderScreen, sendFile, type } from "./setup";

const camera = vi.hoisted(() => ({
  open: vi.fn(),
  close: vi.fn(),
  detach: vi.fn(),
  live: false,
}));
const pose = vi.hoisted(() => ({
  detect: vi.fn(),
  reset: vi.fn(),
  options: {} as Parameters<
    typeof import("@/shared/hooks/usePoseLoop").usePoseLoop
  >[0],
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/engines/media/image", () => ({
  photoFromFile: vi.fn(),
  photoFromVideo: vi.fn(),
}));
vi.mock("@/shared/hooks/useCamera", async () => {
  const { useRef, useState } = await import("react");
  return {
    useCamera() {
      const video = useRef<HTMLVideoElement>(null);
      const [live, setLive] = useState(false);
      return {
        video,
        live,
        detach: camera.detach,
        async open(options: unknown) {
          const stream = await camera.open(options);
          setLive(true);
          return stream;
        },
        close() {
          camera.close();
          setLive(false);
        },
      };
    },
  };
});
vi.mock("@/shared/hooks/usePoseLoop", () => ({
  usePoseLoop(options: typeof pose.options) {
    pose.options = options;
    return { detect: pose.detect, reset: pose.reset };
  },
}));
vi.mock("@/shared/media/frame", () => ({ frameBrightness: () => 0.5 }));

class Recorder {
  static isTypeSupported = () => true;
  static last: Recorder;
  state = "inactive";
  ondataavailable = (_event: { data: Blob }) => {};
  onstop = () => {};
  constructor() {
    Recorder.last = this;
  }
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable({ data: new Blob(["quadros"]) });
    this.onstop();
  }
}

const landmarks = [{ name: "nose" }] as Landmark[];
const onSaved = vi.fn();
const image = new File(["x"], "foto.jpg", { type: "image/jpeg" });
const clip = new File(["x"], "video.webm", { type: "video/webm" });

beforeEach(() => {
  vi.stubGlobal("MediaRecorder", Recorder);
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({})),
  );
  URL.createObjectURL = vi.fn(() => "blob:teste");
  URL.revokeObjectURL = vi.fn();
  for (const mock of [camera.open, camera.close, pose.detect, onSaved])
    mock.mockReset();
  camera.open.mockResolvedValue({});
  vi.mocked(photoFromFile).mockResolvedValue(new Blob(["jpeg"]));
  vi.mocked(photoFromVideo).mockResolvedValue(new Blob(["jpeg"]));
});
afterEach(() => vi.unstubAllGlobals());

describe("foto", () => {
  const analyzed = { ...assessment, status: "review" };
  function mockServer() {
    pose.detect.mockResolvedValue({
      landmarks,
      provider_version: "pose-1",
    } as PoseResult);
    vi.spyOn(kinua, "media").mockResolvedValue(new Blob());
    return {
      upload: vi.spyOn(kinua, "uploadPhoto").mockResolvedValue({ id: "m1" }),
      analyze: vi.spyOn(kinua, "analyze").mockResolvedValue(analyzed),
    };
  }
  const open = () =>
    renderScreen(<Capture assessment={assessment} onSaved={onSaved} />);

  it("só analisa com foto, nivelamento e vista conferidos", async () => {
    const { upload, analyze } = mockServer();
    open();
    const send = () => button("Analisar e salvar captura");
    sendFile(image);
    await screen.findByAltText("Imagem capturada para avaliação");
    check("Conferi o nivelamento da câmera.");
    expect(send().disabled).toBe(true);
    check("Confirmei a vista anterior.");
    fireEvent.click(send());
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(analyzed));
    expect(upload.mock.calls[0].slice(0, 1)).toEqual(["a1"]);
    expect(upload.mock.calls[0][2]).toBe("anterior");
    expect(analyze).toHaveBeenCalledWith("a1", {
      media_id: "m1",
      provider: "MediaPipePoseProvider",
      provider_version: "pose-1",
      landmarks,
      camera_level_confirmed: true,
      view_confirmed: true,
    });
    // Segue para a próxima vista, que precisa ser conferida de novo.
    expect(
      screen.getByLabelText<HTMLInputElement>("Confirmei a vista posterior.")
        .checked,
    ).toBe(false);
  });

  it("sem corpo na foto, nada é calculado e a foto continua na tela", async () => {
    const { analyze } = mockServer();
    pose.detect.mockResolvedValue({ landmarks: [] });
    open();
    sendFile(image);
    await screen.findByAltText("Imagem capturada para avaliação");
    check("Conferi o nivelamento da câmera.");
    check("Confirmei a vista anterior.");
    click("Analisar e salvar captura");
    await screen.findByText(/Não foi possível detectar um corpo/);
    expect(analyze).not.toHaveBeenCalled();
    await screen.findByText("pendente");
  });

  it("foto ainda não analisada segura a saída até ser descartada", async () => {
    open();
    sendFile(image);
    await screen.findByText("pendente");
    click("Descartar foto");
    await screen.findByText("salvo");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:teste");
    expect(button("Abrir câmera")).toBeTruthy();
  });

  it("recusa arquivo que não é foto", async () => {
    open();
    sendFile(new File(["x"], "a.pdf", { type: "application/pdf" }));
    await screen.findByText("Use JPEG, PNG ou WebP.");
    expect(photoFromFile).not.toHaveBeenCalled();
  });

  it("câmera: orienta, captura e desliga", async () => {
    open();
    click("Abrir câmera");
    await screen.findByText("CÂMERA ATIVA");
    act(
      () =>
        void pose.options.onPose(
          { landmarks: [] } as unknown as PoseResult,
          document.createElement("video"),
          () => true,
        ),
    );
    expect(screen.getByText(/Nenhum corpo detectado/)).toBeTruthy();
    Object.defineProperty(document.querySelector("video"), "readyState", {
      value: 4,
    });
    click("Capturar imagem");
    await screen.findByAltText("Imagem capturada para avaliação");
    expect(camera.close).toHaveBeenCalled();
  });

  it("falha da câmera ou do detector aparece na tela", async () => {
    camera.open.mockRejectedValueOnce(new Error("Câmera em uso."));
    open();
    click("Abrir câmera");
    await screen.findByText("Câmera em uso.");
    click("Abrir câmera");
    await screen.findByText("CÂMERA ATIVA");
    act(() => pose.options.onError(new Error("Detector parou.")));
    expect(screen.getByText("Detector parou.")).toBeTruthy();
    expect(pose.reset).toHaveBeenCalled();
    expect(screen.queryByText("CÂMERA ATIVA")).toBeNull();
  });
});

describe("orientação de enquadramento", () => {
  const names =
    "nose left_shoulder right_shoulder left_hip right_hip left_knee right_knee left_ankle right_ankle left_foot_index right_foot_index";
  const body = names
    .split(" ")
    .map((name) => ({ name, x: 0.5, y: 0.5, z: 0, visibility: 0.9 }));

  it.each([
    ["corpo inteiro", body, /Corpo detectado/],
    ["pé fora do quadro", [{ ...body[0], y: 1.2 }, ...body.slice(1)], /Inclua/],
    ["ninguém", [], /Nenhum corpo/],
  ])("%s", (_name, found, hint) => {
    expect(framingHint(found)).toMatch(hint);
  });
});

describe("vídeo", () => {
  const video: Assessment = { ...assessment, mode: "video" };
  const open = (part: Partial<Assessment> = {}) =>
    renderScreen(
      <VideoCapture assessment={{ ...video, ...part }} onSaved={onSaved} />,
    );
  const confirm = () => {
    check("Conferi a câmera fixa e nivelada.");
    check("Confirmei o plano do movimento.");
  };

  it("envia o vídeo conferido e abre o resultado quando fica pronto", async () => {
    const upload = vi
      .spyOn(kinua, "uploadVideo")
      .mockResolvedValue({ id: "m2" });
    const create = vi.spyOn(kinua, "createJob").mockResolvedValue(job);
    const jobs = vi.spyOn(kinua, "jobs").mockResolvedValue([]);
    const ready = { ...video, analyses: [videoAnalysis] };
    vi.spyOn(kinua, "assessment").mockResolvedValue(ready);
    open();
    await waitFor(() => expect(jobs).toHaveBeenCalled());
    sendFile(clip);
    await screen.findByText("pendente");
    type("Vista do vídeo", "lateral_right");
    type("Amostragem", "10");
    expect(button("Processar vídeo").disabled).toBe(true);
    confirm();
    jobs.mockResolvedValue([job]);
    click("Processar vídeo");
    await screen.findByText("Na fila");
    expect(upload).toHaveBeenCalledWith("a1", clip, "lateral_right");
    expect(create).toHaveBeenCalledWith("a1", {
      media_id: "m2",
      fps: 10,
      camera_level_confirmed: true,
      view_confirmed: true,
    });
    // Já está no servidor: pode sair da tela, mas não enviar de novo.
    await screen.findByText("salvo");
    expect(button("Processar vídeo").disabled).toBe(true);

    jobs.mockResolvedValue([{ ...job, state: "succeeded", progress: 1 }]);
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(ready), {
      timeout: 4000,
    });
  });

  it("envio que falha mantém o vídeo para tentar de novo", async () => {
    vi.spyOn(kinua, "jobs").mockResolvedValue([]);
    vi.spyOn(kinua, "uploadVideo").mockRejectedValue(
      new ApiError("Vídeo incompatível.", 422),
    );
    open();
    sendFile(clip);
    confirm();
    click("Processar vídeo");
    await screen.findByText("Vídeo incompatível.");
    await screen.findByText("pendente");
    expect(button("Processar vídeo").disabled).toBe(false);
    click("Descartar vídeo");
    await screen.findByText("salvo");
  });

  it("gravação segura a saída do começo ao fim", async () => {
    vi.spyOn(kinua, "jobs").mockResolvedValue([]);
    open();
    click("Gravar movimento");
    await screen.findByText(/Gravando/);
    await screen.findByText("pendente");
    await waitFor(() => expect(button("Parar gravação").disabled).toBe(false), {
      timeout: 3000,
    });
    click("Parar gravação");
    await screen.findByText("Descartar vídeo");
    await screen.findByText("pendente");
  });

  it("processamento que falhou pode ser repetido; o da fila, cancelado", async () => {
    const failed: ProcessingJob = {
      ...job,
      state: "failed",
      error: "Corpo não encontrado.",
    };
    const jobs = vi.spyOn(kinua, "jobs").mockResolvedValue([failed]);
    const create = vi
      .spyOn(kinua, "createJob")
      .mockResolvedValue({ ...job, id: "j2" });
    const cancel = vi.spyOn(kinua, "cancelJob").mockResolvedValue(undefined);
    open({ jobs: [failed] });
    await screen.findByText("Corpo não encontrado.");
    await waitFor(() =>
      expect(button("Tentar novamente").disabled).toBe(false),
    );
    click("Tentar novamente");
    await screen.findByText("Na fila");
    expect(create).toHaveBeenCalledWith("a1", {
      ...failed.options,
      media_id: "m2",
    });
    jobs.mockResolvedValue([{ ...job, id: "j2", state: "cancelled" }]);
    click("Cancelar processamento");
    await screen.findByText("Cancelado");
    expect(cancel).toHaveBeenCalledWith("j2");
  });

  it("ROM: exige a conferência antes de gravar e mostra a prévia ao vivo", async () => {
    vi.spyOn(kinua, "jobs").mockResolvedValue([]);
    const preview = vi.spyOn(kinua, "previewROM").mockResolvedValue({
      measurements: [
        {
          key: "right_rom",
          label: "Direito",
          value: 42,
          unit: "°",
          confidence: 0.9,
          details: { region: "knee", side: "right" },
        },
      ],
      quality: { messages: ["Boa luz."] },
    });
    open({
      side: "left",
      rom_session: {
        movement: "knee_flexion",
        version: "rom-1",
        definition: movement,
      },
    });
    expect(
      screen.getByLabelText<HTMLSelectElement>("Vista do vídeo").value,
    ).toBe("lateral_left");
    expect(button("Gravar movimento").disabled).toBe(true);
    confirm();
    click("Gravar movimento");
    await screen.findByText("Detectando segmentos…");
    const feed = (value: () => boolean = () => true) =>
      act(async () => {
        await pose.options.onPose(
          { landmarks } as PoseResult,
          document.createElement("video"),
          value,
        );
      });
    await feed();
    expect(screen.getByText(/Direito:/).textContent).toBe("Direito: 42.0°");
    expect(screen.getByText("Boa luz.")).toBeTruthy();
    expect(preview.mock.calls[0][0]).toMatchObject({
      movement: "knee_flexion",
      side: "left",
      view: "lateral_left",
    });
    // Resposta atrasada, de uma gravação que já parou, é ignorada.
    preview.mockResolvedValue({ measurements: [], quality: { messages: [] } });
    await feed(() => false);
    expect(screen.getByText(/Direito:/)).toBeTruthy();
    act(() => pose.options.onError(new Error("Detector parou.")));
    expect(screen.getByText("Detector parou.")).toBeTruthy();
  });
});
