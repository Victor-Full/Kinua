// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useVideoRecorder } from "@/shared/hooks/useVideoRecorder";

const camera = vi.hoisted(() => ({
  open: vi.fn(),
  close: vi.fn(),
  detach: vi.fn(),
}));
vi.mock("@/shared/hooks/useCamera", () => ({
  useCamera: () => ({ ...camera, video: { current: null } }),
}));

class FakeRecorder {
  static supported = true;
  static last: FakeRecorder;
  static isTypeSupported = () => FakeRecorder.supported;
  state = "inactive";
  ondataavailable = (_event: { data: Blob }) => {};
  onstop = () => {};
  onerror = () => {};
  constructor() {
    FakeRecorder.last = this;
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

const onFile = vi.fn();
const onError = vi.fn();
const render = () => renderHook(() => useVideoRecorder({ onFile, onError }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  FakeRecorder.supported = true;
  camera.open.mockResolvedValue({});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it("grava e entrega um arquivo só", async () => {
  const { result } = render();
  await act(() => result.current.record());
  expect(result.current.recording).toBe(true);
  act(() => vi.advanceTimersByTime(3000));
  expect(result.current.seconds).toBe(3);
  act(() => result.current.stop());
  expect(result.current.recording).toBe(false);
  expect(camera.close).toHaveBeenCalled();
  expect(onFile).toHaveBeenCalledOnce();
  expect(onFile.mock.calls[0][0].size).toBeGreaterThan(0);
});

it("para sozinho antes do limite de um minuto do servidor", async () => {
  const { result } = render();
  await act(() => result.current.record());
  act(() => vi.advanceTimersByTime(59_000));
  expect(result.current.recording).toBe(false);
  expect(onFile).toHaveBeenCalledOnce();
});

it("só deixa parar depois do primeiro segundo", async () => {
  const { result } = render();
  await act(() => result.current.record());
  act(() => vi.advanceTimersByTime(900));
  expect(result.current.canStop).toBe(false);
  act(() => vi.advanceTimersByTime(100));
  expect(result.current.canStop).toBe(true);
});

it("conta pelo relógio quando o aparelho atrasa os avisos", async () => {
  const { result } = render();
  await act(() => result.current.record());
  const now = performance.now();
  vi.spyOn(performance, "now").mockReturnValue(now + 59_000);
  act(() => vi.advanceTimersByTime(1000));
  expect(result.current.recording).toBe(false);
  expect(onFile).toHaveBeenCalledOnce();
});

it("gravação vazia não vira arquivo e pede outra", async () => {
  const { result } = render();
  await act(() => result.current.record());
  FakeRecorder.last.ondataavailable = () => {};
  act(() => result.current.stop());
  expect(onFile).not.toHaveBeenCalled();
  expect(onError).toHaveBeenLastCalledWith(
    expect.stringContaining("Grave de novo"),
  );
});

it("sair da tela encerra a gravação sem entregar arquivo", async () => {
  const { result, unmount } = render();
  await act(() => result.current.record());
  unmount();
  expect(FakeRecorder.last.state).toBe("inactive");
  expect(onFile).not.toHaveBeenCalled();
});

it("avisa câmera desconectada, falha do gravador e formato", async () => {
  const { result } = render();
  await act(() => result.current.record());
  act(() => camera.open.mock.calls[0][0].onDisconnect());
  expect(onError).toHaveBeenLastCalledWith(
    expect.stringContaining("desconectada"),
  );
  await act(() => result.current.record());
  act(() => FakeRecorder.last.onerror());
  expect(onError).toHaveBeenLastCalledWith(
    expect.stringContaining("Falha na gravação"),
  );
  FakeRecorder.supported = false;
  await act(() => result.current.record());
  expect(onError).toHaveBeenLastCalledWith(
    expect.stringContaining("formato compatível"),
  );
});

it("sem suporte ou com a tela já fechada, não grava", async () => {
  const { result } = render();
  camera.open.mockResolvedValueOnce(null);
  await act(() => result.current.record());
  expect(result.current.recording).toBe(false);
  vi.stubGlobal("MediaRecorder", undefined);
  await act(() => result.current.record());
  expect(onError).toHaveBeenLastCalledWith(
    expect.stringContaining("Gravação indisponível"),
  );
  expect(result.current.opening).toBe(false);
});
