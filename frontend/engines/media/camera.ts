export function cameraError(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Acesso à câmera não autorizado. Permita a câmera no navegador ou envie um arquivo.";
  if (name === "NotFoundError" || name === "DevicesNotFoundError")
    return "Nenhuma câmera encontrada. Conecte uma câmera ou envie um arquivo.";
  if (name === "NotReadableError" || name === "TrackStartError")
    return "A câmera está ocupada ou foi desconectada. Confira o dispositivo e tente novamente.";
  if (name === "OverconstrainedError")
    return "A câmera não suporta a configuração solicitada. Use outro dispositivo ou envie um arquivo.";
  return error instanceof Error
    ? error.message
    : "Não foi possível iniciar a câmera.";
}

export function stopStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((track) => track.stop());
}

/** Abre a câmera traseira em HD, sem áudio. */
export async function openCamera(
  unavailable = "Câmera indisponível. Abra em localhost ou HTTPS.",
): Promise<MediaStream> {
  // Sem HTTPS o navegador nem expõe mediaDevices.
  if (!navigator.mediaDevices?.getUserMedia) throw new Error(unavailable);
  return navigator.mediaDevices.getUserMedia({
    video: {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      facingMode: "environment",
    },
    audio: false,
  });
}

/** Avisa quando a câmera é desconectada ou a permissão é retirada. */
export function onCameraEnded(stream: MediaStream, listener: () => void): void {
  stream
    .getVideoTracks()
    .forEach((track) => track.addEventListener("ended", listener));
}
