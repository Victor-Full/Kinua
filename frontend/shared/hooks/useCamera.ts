import { useCallback, useEffect, useRef, useState } from "react";
import {
  cameraError,
  onCameraEnded,
  openCamera,
  stopStream,
} from "@/engines/media/camera";

/** Câmera ligada ao `<video ref={video}>`; desliga sozinha ao sair da tela. */
export function useCamera() {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const mounted = useRef(true);
  const [live, setLive] = useState(false);

  const close = useCallback(() => {
    stopStream(stream.current);
    stream.current = null;
    setLive(false);
  }, []);

  /** Solta o `<video>` da câmera para ele tocar um arquivo. */
  const detach = useCallback(() => {
    if (video.current) video.current.srcObject = null;
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopStream(stream.current);
      stream.current = null;
    };
  }, []);

  /**
   * Devolve null se a tela foi fechada enquanto o navegador pedia permissão.
   * Falhas são lançadas já com a mensagem para o usuário.
   */
  const open = useCallback(
    async (options: {
      onDisconnect: () => void;
      unavailable?: string;
    }): Promise<MediaStream | null> => {
      try {
        const opened = await openCamera(options.unavailable);
        if (!mounted.current) {
          stopStream(opened);
          return null;
        }
        stopStream(stream.current);
        stream.current = opened;
        onCameraEnded(opened, () => {
          if (!mounted.current || stream.current !== opened) return;
          close();
          options.onDisconnect();
        });
        if (video.current) {
          video.current.srcObject = opened;
          await video.current.play();
        }
        if (!mounted.current) return null;
        setLive(true);
        return opened;
      } catch (reason) {
        if (!mounted.current) return null;
        close();
        throw new Error(cameraError(reason));
      }
    },
    [close],
  );

  return { video, detach, open, close, live };
}
