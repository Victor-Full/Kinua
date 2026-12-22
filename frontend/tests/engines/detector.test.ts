import { afterEach, beforeEach, expect, it, vi } from "vitest";

const request = vi.fn();
beforeEach(() => {
  vi.resetModules();
  request.mockReset().mockImplementation(async () => new Response("x"));
  vi.stubGlobal("fetch", request);
});
afterEach(() => vi.unstubAllGlobals());

const load = async () =>
  (await import("@/engines/media/detector")).prefetchDetector;

it("baixa cada arquivo do detector uma única vez", async () => {
  const prefetchDetector = await load();
  await Promise.all([prefetchDetector(), prefetchDetector()]);
  await prefetchDetector();
  expect(request.mock.calls.map(([file]) => file)).toEqual([
    "/wasm/vision_wasm_internal.js",
    "/wasm/vision_wasm_internal.wasm",
    "/models/pose_landmarker_lite.task",
  ]);
});

it("falha em silêncio e tenta de novo na próxima captura", async () => {
  const prefetchDetector = await load();
  request.mockRejectedValueOnce(new Error("rede"));
  await expect(prefetchDetector()).resolves.toBeUndefined();
  await prefetchDetector();
  expect(request).toHaveBeenCalledTimes(4);
});

it("explica a falta de aceleração gráfica e preserva as outras falhas", async () => {
  const { detectorError } = await import("@/engines/media/detector");
  // Textos reais do Chrome, do Firefox, do Safari e do Firefox no Windows.
  for (const message of [
    "Cannot read properties of undefined (reading 'activeTexture')",
    'can\'t access property "activeTexture", GLctx is undefined',
    "undefined is not an object (evaluating 'GLctx.activeTexture')",
    "Aborted(). Build with -sASSERTIONS for more info.",
    "Can't find variable: document",
  ]) {
    const cause = new Error(message);
    expect(detectorError(cause)).toMatchObject({
      message: expect.stringContaining("aceleração de hardware"),
      cause,
    });
  }
  const other = new Error("Mais de uma pessoa detectada.");
  expect(detectorError(other)).toBe(other);
  expect(detectorError("texto")).toBe("texto");
});
