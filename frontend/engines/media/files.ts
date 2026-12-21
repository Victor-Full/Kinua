const MB = 1024 * 1024;
// Mesmos limites do backend (max_upload_bytes e max_video_bytes).
const MAX_IMAGE_BYTES = 20 * MB;
const MAX_VIDEO_BYTES = 100 * MB;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const VIDEO_TYPES = ["video/webm;codecs=vp8", "video/webm", "video/mp4"];

type FileInfo = Pick<File, "size" | "type">;

/** Devolve o motivo da recusa, ou null quando o arquivo é aceito. */
export function imageFileError(file: FileInfo): string | null {
  if (file.size > MAX_IMAGE_BYTES) return "Use uma imagem de até 20 MB.";
  if (!IMAGE_TYPES.includes(file.type)) return "Use JPEG, PNG ou WebP.";
  return null;
}

export function videoFileError(file: Pick<File, "size">): string | null {
  return file.size > MAX_VIDEO_BYTES ? "Limite de 100 MB." : null;
}

/** Primeiro formato de gravação aceito pelo navegador (iPhone usa MP4). */
export function recordingMime(
  isSupported: (type: string) => boolean,
): string | undefined {
  return VIDEO_TYPES.find(isSupported);
}

export const recordingExtension = (mime: string) =>
  mime.includes("mp4") ? "mp4" : "webm";
