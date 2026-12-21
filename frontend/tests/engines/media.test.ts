import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cameraError,
  onCameraEnded,
  openCamera,
  stopStream,
} from "@/engines/media/camera";
import { downloadReport } from "@/engines/media/download";
import {
  imageFileError,
  recordingExtension,
  recordingMime,
  videoFileError,
} from "@/engines/media/files";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("câmera", () => {
  it("explica quando a página não está em HTTPS", async () => {
    vi.stubGlobal("navigator", {});
    await expect(openCamera()).rejects.toThrow("HTTPS");
    await expect(openCamera("Sem gravação.")).rejects.toThrow("Sem gravação.");
  });

  it("pede a câmera traseira e nunca o microfone", async () => {
    const getUserMedia = vi.fn().mockResolvedValue("stream");
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    expect(await openCamera()).toBe("stream");
    expect(getUserMedia.mock.calls[0][0]).toMatchObject({
      audio: false,
      video: { facingMode: "environment" },
    });
  });

  it("desliga todas as faixas e aceita câmera já fechada", () => {
    const tracks = [{ stop: vi.fn() }, { stop: vi.fn() }];
    stopStream({ getTracks: () => tracks } as unknown as MediaStream);
    for (const track of tracks) expect(track.stop).toHaveBeenCalledOnce();
    expect(() => stopStream(null)).not.toThrow();
  });

  it("avisa quando a câmera é desconectada", () => {
    const track = new EventTarget();
    const listener = vi.fn();
    onCameraEnded(
      { getVideoTracks: () => [track] } as unknown as MediaStream,
      listener,
    );
    track.dispatchEvent(new Event("ended"));
    expect(listener).toHaveBeenCalledOnce();
  });

  it("trata erros desconhecidos", () => {
    expect(cameraError(new Error("Sem suporte."))).toBe("Sem suporte.");
    expect(cameraError("?")).toBe("Não foi possível iniciar a câmera.");
  });
});

describe("arquivos", () => {
  const MB = 1024 * 1024;
  it("aplica os limites de foto", () => {
    expect(imageFileError({ size: 20 * MB, type: "image/png" })).toBeNull();
    expect(imageFileError({ size: 20 * MB + 1, type: "image/png" })).toContain(
      "20 MB",
    );
    expect(imageFileError({ size: 1, type: "image/svg+xml" })).toContain(
      "JPEG",
    );
  });
  it("aplica o limite de vídeo", () => {
    expect(videoFileError({ size: 100 * MB })).toBeNull();
    expect(videoFileError({ size: 100 * MB + 1 })).toContain("100 MB");
  });
  it("escolhe um formato que o navegador grava", () => {
    expect(recordingMime(() => true)).toBe("video/webm;codecs=vp8");
    const iphone = recordingMime((type) => type === "video/mp4")!;
    expect(recordingExtension(iphone)).toBe("mp4");
    expect(recordingExtension("video/webm")).toBe("webm");
    expect(recordingMime(() => false)).toBeUndefined();
  });
});

describe("relatório PDF", () => {
  function setup(response: Response) {
    vi.useFakeTimers();
    const link = { href: "", download: "", click: vi.fn() };
    const fetchMock = vi.fn().mockResolvedValue(response);
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("document", { createElement: () => link });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:1");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockReturnValue();
    return { link, fetchMock, revoke };
  }

  it("baixa com nome previsível e libera a memória", async () => {
    const { link, fetchMock, revoke } = setup(new Response("pdf"));
    await downloadReport("a1", "avaliacao");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/assessments/a1/report");
    expect(link).toMatchObject({
      href: "blob:1",
      download: "avaliacao-a1.pdf",
    });
    expect(link.click).toHaveBeenCalledOnce();
    expect(revoke).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith("blob:1");
  });

  it("codifica os parâmetros da comparação", async () => {
    const { fetchMock } = setup(new Response("pdf"));
    await downloadReport("b", "evolucao", { compare_to: "x&y" });
    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/assessments/b/report?compare_to=x%26y",
    );
  });

  it("não baixa nada quando o servidor falha", async () => {
    const { link } = setup(new Response("", { status: 500 }));
    await expect(downloadReport("b", "evolucao")).rejects.toThrow("evolução");
    expect(link.click).not.toHaveBeenCalled();
  });
});
