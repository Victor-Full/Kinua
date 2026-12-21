// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { photoFromFile, photoFromVideo } from "@/engines/media/image";

const drawImage = vi.fn();
let encoded: Blob | null;
let toBlob: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  encoded = new Blob(["x"], { type: "image/jpeg" });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage,
  } as never);
  toBlob = vi
    .spyOn(HTMLCanvasElement.prototype, "toBlob")
    .mockImplementation((done) => done(encoded));
});
afterEach(() => {
  drawImage.mockClear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function bitmap(width: number, height: number) {
  const image = { width, height, close: vi.fn() };
  vi.stubGlobal("createImageBitmap", async () => image);
  return image;
}
const file = new File(["x"], "foto.png", { type: "image/png" });

it("reduz o lado maior a 1920 e libera a memória", async () => {
  const image = bitmap(3840, 2160);
  expect(await photoFromFile(file)).toBe(encoded);
  expect(drawImage).toHaveBeenCalledWith(image, 0, 0, 1920, 1080);
  expect(toBlob).toHaveBeenCalledWith(expect.anything(), "image/jpeg", 0.95);
  expect(image.close).toHaveBeenCalledOnce();
});

it("não amplia foto pequena", async () => {
  const image = bitmap(640, 480);
  await photoFromFile(file);
  expect(drawImage).toHaveBeenCalledWith(image, 0, 0, 640, 480);
});

it("recusa acima de 20 megapixels sem deixar a imagem na memória", async () => {
  const image = bitmap(5001, 4000);
  await expect(photoFromFile(file)).rejects.toThrow("20 megapixels");
  expect(image.close).toHaveBeenCalledOnce();
});

it("câmera: mantém o tamanho original e avisa se falhar", async () => {
  const video = { videoWidth: 1280, videoHeight: 720 } as HTMLVideoElement;
  await photoFromVideo(video);
  expect(drawImage).toHaveBeenCalledWith(video, 0, 0, 1280, 720);
  encoded = null;
  await expect(photoFromVideo(video)).rejects.toThrow("capturar a imagem");
});
