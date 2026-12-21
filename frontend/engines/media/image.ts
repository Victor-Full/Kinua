const MAX_PIXELS = 20_000_000;
const MAX_SIDE = 1920;

// Tamanho e qualidade chegam à análise: mudar aqui muda as medidas.
async function toJpeg(
  source: CanvasImageSource,
  width: number,
  height: number,
  failure: string,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(source, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.95),
  );
  if (!blob) throw new Error(failure);
  return blob;
}

/** Foto do quadro atual do vídeo, no tamanho original da câmera. */
export const photoFromVideo = (video: HTMLVideoElement): Promise<Blob> =>
  toJpeg(
    video,
    video.videoWidth,
    video.videoHeight,
    "Não foi possível capturar a imagem.",
  );

/** Prepara a foto enviada: limita o lado maior e converte para JPEG. */
export async function photoFromFile(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > MAX_PIXELS)
      throw new Error("Limite de 20 megapixels.");
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    return await toJpeg(
      bitmap,
      Math.round(bitmap.width * scale),
      Math.round(bitmap.height * scale),
      "Imagem incompatível.",
    );
  } finally {
    bitmap.close();
  }
}
