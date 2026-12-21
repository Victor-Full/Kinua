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
