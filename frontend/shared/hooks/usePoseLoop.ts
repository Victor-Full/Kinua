import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  type RefObject,
} from "react";
import { detectorError, prefetchDetector } from "@/engines/media/detector";
import { drawSkeleton } from "@/vision/draw";
import { MediaPipePoseProvider } from "@/vision/provider";
import type { PoseProvider, PoseResult } from "@/vision/types";

const createDetector = (): PoseProvider => new MediaPipePoseProvider();

/**
 * Detecta e desenha o esqueleto sobre o vídeo enquanto `active`.
 *
 * Só agenda e entrega os landmarks; o detector em si fica em `vision/`. Um
 * quadro novo só começa quando o anterior terminou.
 */
export function usePoseLoop({
  video,
  canvas,
  active,
  fps,
  onPose,
  onError,
}: {
  video: RefObject<HTMLVideoElement | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
  active: boolean;
  fps: number;
  onPose: (
    pose: PoseResult,
    source: HTMLVideoElement,
    isCurrent: () => boolean,
  ) => void | Promise<void>;
  onError: (error: unknown) => void;
}) {
  const detector = useRef<PoseProvider | null>(null);

  const detect = useCallback(async (image: ImageBitmap) => {
    detector.current ??= createDetector();
    try {
      return await detector.current.detect(image);
    } catch (error) {
      throw detectorError(error);
    }
  }, []);

  /** Descarta o detector; o próximo uso cria outro. */
  const reset = useCallback(() => {
    detector.current?.close();
    detector.current = null;
  }, []);

  useEffect(() => reset, [reset]);
  useEffect(() => void prefetchDetector(), []);

  const handlePose = useEffectEvent(onPose);
  const handleError = useEffectEvent(onError);

  useEffect(() => {
    if (!active) return;
    let stopped = false,
      processing = false;
    const timer = setInterval(async () => {
      const source = video.current;
      if (stopped || processing || !source || source.readyState < 2) return;
      processing = true;
      try {
        const pose = await detect(await createImageBitmap(source));
        if (stopped) return;
        if (canvas.current)
          drawSkeleton(
            canvas.current,
            pose.landmarks,
            source.videoWidth,
            source.videoHeight,
          );
        await handlePose(pose, source, () => !stopped);
      } catch (error) {
        if (!stopped) handleError(error);
      } finally {
        processing = false;
      }
    }, 1000 / fps);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [active, fps, video, canvas, detect]);

  return { detect, reset };
}
