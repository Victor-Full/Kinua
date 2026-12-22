// @vitest-environment happy-dom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCamera } from "@/shared/hooks/useCamera";
import { usePoseLoop } from "@/shared/hooks/usePoseLoop";
import { frameBrightness } from "@/shared/media/frame";

const { detect, closeDetector, created } = vi.hoisted(() => ({
  detect: vi.fn(),
  closeDetector: vi.fn(),
  created: vi.fn(),
}));
vi.mock("@/vision/provider", () => ({
  MediaPipePoseProvider: class {
    constructor() {
      created();
    }
    detect = detect;
    close = closeDetector;
  },
}));
vi.mock("@/engines/media/detector", async (original) => ({
  ...(await original<typeof import("@/engines/media/detector")>()),
  prefetchDetector: vi.fn(),
}));
vi.mock("@/vision/draw", () => ({ drawSkeleton: vi.fn() }));

class FakeTrack extends EventTarget {
  stop = vi.fn();
}
function fakeStream() {
  const track = new FakeTrack();
  return {
    track,
    stream: {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream,
  };
}

const getUserMedia = vi.fn();
function openScreen() {
  const { result, unmount } = renderHook(() => useCamera());
  result.current.video.current = document.createElement("video");
  return { screen: result, unmount };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({})),
  );
  Object.defineProperty(HTMLVideoElement.prototype, "srcObject", {
    configurable: true,
    writable: true,
    value: null,
  });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const mock of [getUserMedia, detect, closeDetector, created])
    mock.mockReset();
});

describe("useCamera", () => {
  const onDisconnect = vi.fn();
  beforeEach(() => onDisconnect.mockReset());

  it("abre, mostra no vídeo e desliga", async () => {
    const { stream, track } = fakeStream();
    getUserMedia.mockResolvedValue(stream);
    const { screen } = openScreen();
    await act(async () => void (await screen.current.open({ onDisconnect })));
    expect(screen.current.live).toBe(true);
    expect(screen.current.video.current?.srcObject).toBe(stream);
    act(() => screen.current.close());
    expect(screen.current.live).toBe(false);
    expect(track.stop).toHaveBeenCalled();
    act(() => screen.current.detach());
    expect(screen.current.video.current?.srcObject).toBeNull();
  });

  it("desliga a câmera ao sair da tela", async () => {
    const { stream, track } = fakeStream();
    getUserMedia.mockResolvedValue(stream);
    const { screen, unmount } = openScreen();
    await act(async () => void (await screen.current.open({ onDisconnect })));
    unmount();
    expect(track.stop).toHaveBeenCalled();
  });

  it("não deixa a câmera ligada se a tela fechou durante a permissão", async () => {
    const { stream, track } = fakeStream();
    let allow: (s: MediaStream) => void = () => {};
    getUserMedia.mockReturnValue(new Promise((r) => (allow = r)));
    const { screen, unmount } = openScreen();
    const opening = screen.current.open({ onDisconnect });
    unmount();
    allow(stream);
    expect(await opening).toBeNull();
    expect(track.stop).toHaveBeenCalled();
  });

  it("ignora a recusa que chega depois de sair da tela", async () => {
    let refuse: (e: Error) => void = () => {};
    getUserMedia.mockReturnValue(new Promise((_, r) => (refuse = r)));
    const { screen, unmount } = openScreen();
    const opening = screen.current.open({ onDisconnect });
    unmount();
    refuse(new Error("negado"));
    expect(await opening).toBeNull();
  });

  it("explica a falha em português", async () => {
    getUserMedia.mockRejectedValue(
      Object.assign(new Error("x"), { name: "NotAllowedError" }),
    );
    const { screen } = openScreen();
    await act(async () => {
      await expect(screen.current.open({ onDisconnect })).rejects.toThrow(
        "Acesso à câmera não autorizado",
      );
    });
    expect(screen.current.live).toBe(false);
  });

  it("avisa se a câmera for desconectada, mas só a que está em uso", async () => {
    const first = fakeStream(),
      second = fakeStream();
    getUserMedia
      .mockResolvedValueOnce(first.stream)
      .mockResolvedValueOnce(second.stream);
    const { screen } = openScreen();
    await act(async () => void (await screen.current.open({ onDisconnect })));
    await act(async () => void (await screen.current.open({ onDisconnect })));
    expect(first.track.stop).toHaveBeenCalled();
    act(() => void first.track.dispatchEvent(new Event("ended")));
    expect(onDisconnect).not.toHaveBeenCalled();
    expect(screen.current.live).toBe(true);
    act(() => void second.track.dispatchEvent(new Event("ended")));
    expect(onDisconnect).toHaveBeenCalledTimes(1);
    expect(screen.current.live).toBe(false);
  });
});

describe("usePoseLoop", () => {
  const source = { readyState: 4, videoWidth: 640, videoHeight: 480 };
  const pose = { landmarks: [], provider: "p", provider_version: "1" };
  const onPose = vi.fn(),
    onError = vi.fn();
  const start = (active = true, ready = source) =>
    renderHook(
      (props: { active: boolean }) =>
        usePoseLoop({
          video: { current: ready as HTMLVideoElement },
          canvas: { current: document.createElement("canvas") },
          active: props.active,
          fps: 10,
          onPose,
          onError,
        }),
      { initialProps: { active } },
    );
  beforeEach(() => {
    onPose.mockReset();
    onError.mockReset();
  });

  it("entrega a pose no ritmo pedido, com um único detector", async () => {
    detect.mockResolvedValue(pose);
    start();
    await vi.advanceTimersByTimeAsync(300);
    expect(onPose).toHaveBeenCalledTimes(3);
    expect(onPose.mock.calls[0][0]).toBe(pose);
    expect(created).toHaveBeenCalledTimes(1);
  });

  it("não acumula quadros quando o detector é lento", async () => {
    let finish: (p: typeof pose) => void = () => {};
    detect.mockImplementation(() => new Promise((r) => (finish = r)));
    start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(detect).toHaveBeenCalledTimes(1);
    finish(pose);
    await vi.advanceTimersByTimeAsync(100);
    expect(detect).toHaveBeenCalledTimes(2);
  });

  it("espera o vídeo ter imagem", async () => {
    start(true, { ...source, readyState: 1 });
    await vi.advanceTimersByTimeAsync(500);
    expect(detect).not.toHaveBeenCalled();
  });

  it("descarta a pose que chega depois de parar", async () => {
    let finish: (p: typeof pose) => void = () => {};
    detect.mockImplementation(() => new Promise((r) => (finish = r)));
    const { rerender } = start();
    await vi.advanceTimersByTimeAsync(100);
    rerender({ active: false });
    finish(pose);
    await vi.advanceTimersByTimeAsync(500);
    expect(onPose).not.toHaveBeenCalled();
    expect(detect).toHaveBeenCalledTimes(1);
  });

  it("informa à tela quando o resultado ficou velho", async () => {
    detect.mockResolvedValue(pose);
    const { rerender } = start();
    await vi.advanceTimersByTimeAsync(100);
    const isCurrent = onPose.mock.calls[0][2] as () => boolean;
    expect(isCurrent()).toBe(true);
    rerender({ active: false });
    expect(isCurrent()).toBe(false);
  });

  it("avisa o erro e recria o detector depois de reset", async () => {
    detect.mockRejectedValueOnce(new Error("falhou")).mockResolvedValue(pose);
    const { result } = start();
    await vi.advanceTimersByTimeAsync(100);
    expect(onError).toHaveBeenCalledWith(new Error("falhou"));
    act(() => result.current.reset());
    expect(closeDetector).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(created).toHaveBeenCalledTimes(2);
  });

  it("libera o detector ao sair da tela", async () => {
    detect.mockResolvedValue(pose);
    const { result, unmount } = start(false);
    await result.current.detect({} as ImageBitmap);
    unmount();
    expect(closeDetector).toHaveBeenCalledTimes(1);
  });
});

it("frameBrightness vai de preto (0) a branco (1)", () => {
  const paint = (level: number) =>
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
      getImageData: () => ({
        data: new Uint8ClampedArray(16 * 16 * 4).fill(level),
      }),
    } as unknown as RenderingContext);
  const source = document.createElement("video");
  paint(0);
  expect(frameBrightness(source)).toBe(0);
  paint(255);
  expect(frameBrightness(source)).toBeCloseTo(1);
});
