import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/engines/http/errors";
import { recordingExtension, recordingMime } from "@/engines/media/files";
import { useCamera } from "./useCamera";

const MAX_SECONDS = 60;
const BITS_PER_SECOND = 2_500_000;
const UNAVAILABLE =
  "Gravação indisponível. Use HTTPS/localhost ou envie um vídeo.";

/** Grava a câmera em arquivo, por até um minuto. */
export function useVideoRecorder({
  onFile,
  onError,
}: {
  onFile: (file: File) => void;
  onError: (message: string) => void;
}) {
  const { video, open, close, detach } = useCamera();
  const [recording, setRecording] = useState(false);
  const [opening, setOpening] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const mounted = useRef(true);

  const halt = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      halt();
    };
  }, [halt]);

  function stop() {
    halt();
    close();
    setRecording(false);
  }

  async function record() {
    setOpening(true);
    try {
      if (!window.MediaRecorder) throw new Error(UNAVAILABLE);
      const stream = await open({
        unavailable: UNAVAILABLE,
        onDisconnect() {
          stop();
          onError(
            "A câmera foi desconectada. Confira a gravação antes de continuar.",
          );
        },
      });
      if (!stream) return;
      const mime = recordingMime((m) => MediaRecorder.isTypeSupported(m));
      if (!mime)
        throw new Error("Navegador sem formato compatível de gravação.");
      const parts: Blob[] = [];
      const current = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: BITS_PER_SECOND,
      });
      recorder.current = current;
      current.ondataavailable = (event) => {
        if (event.data.size) parts.push(event.data);
      };
      current.onerror = () => {
        stop();
        onError("Falha na gravação. Confira a câmera e tente novamente.");
      };
      current.onstop = () => {
        if (mounted.current)
          onFile(
            new File(parts, "captura." + recordingExtension(mime), {
              type: mime,
            }),
          );
      };
      current.start();
      setRecording(true);
      setSeconds(0);
      let elapsed = 0;
      timer.current = setInterval(() => {
        elapsed++;
        setSeconds(elapsed);
        if (elapsed >= MAX_SECONDS) stop();
      }, 1000);
    } catch (reason) {
      stop();
      onError(errorMessage(reason));
    } finally {
      setOpening(false);
    }
  }

  return { video, detach, recording, opening, seconds, record, stop };
}
