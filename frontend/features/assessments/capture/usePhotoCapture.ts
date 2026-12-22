import { useEffect, useRef, useState } from "react";
import { kinua } from "@/engines/api/endpoints";
import type { Assessment } from "@/engines/api/types";
import { errorMessage } from "@/engines/http/errors";
import { imageFileError } from "@/engines/media/files";
import { photoFromFile, photoFromVideo } from "@/engines/media/image";
import { useCamera } from "@/shared/hooks/useCamera";
import { usePoseLoop } from "@/shared/hooks/usePoseLoop";
import { useUnsavedGuard } from "@/shared/providers/UnsavedChanges";
import { framingHint } from "./framing";
import { nextView } from "./views";

export type PhotoCapture = ReturnType<typeof usePhotoCapture>;

/** Captura postural: câmera ou arquivo, conferência e envio para análise. */
export function usePhotoCapture(
  assessment: Assessment,
  onSaved: (assessment: Assessment) => void,
) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { video, live, open, close: stop } = useCamera();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [view, setView] = useState("anterior");
  const [level, setLevel] = useState(false);
  const [plane, setPlane] = useState(false);
  const [fps, setFps] = useState(5);
  const [hint, setHint] = useState("Aguardando câmera");
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [stage, setStage] = useState("");

  // A foto só existe no navegador até ser analisada.
  useUnsavedGuard(!!photo);
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.url);
    },
    [photo],
  );
  const pose = usePoseLoop({
    video,
    canvas,
    active: live,
    fps,
    onPose: ({ landmarks }) => setHint(framingHint(landmarks)),
    onError(reason) {
      setError(errorMessage(reason));
      stop();
      pose.reset();
    },
  });

  function keep(blob: Blob, message: string) {
    setPhoto({ blob, url: URL.createObjectURL(blob) });
    setHint(message);
  }
  function selectView(next: string) {
    setView(next);
    // Cada vista precisa ser conferida de novo.
    setPlane(false);
  }
  async function start() {
    setError("");
    setBusy(true);
    setPhoto(null);
    setHint("Carregando detector corporal…");
    try {
      await open({
        onDisconnect: () =>
          setError(
            "A câmera foi desconectada. Conecte novamente ou envie uma foto.",
          ),
      });
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }
  async function capture() {
    if (!video.current || video.current.readyState < 2) return;
    try {
      const blob = await photoFromVideo(video.current);
      stop();
      keep(blob, "Imagem capturada. Confira o plano antes de processar.");
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }
  async function upload(file: File) {
    stop();
    setPhoto(null);
    const refused = imageFileError(file);
    setError(refused ?? "");
    if (refused) return;
    try {
      keep(await photoFromFile(file), "Foto pronta para análise.");
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }
  function discard() {
    setPhoto(null);
    setHint("Foto descartada.");
  }
  async function analyze() {
    if (!photo) return;
    setBusy(true);
    setError("");
    try {
      setStage("Salvando imagem…");
      const media = await kinua.uploadPhoto(assessment.id, photo.blob, view);
      setStage("Detectando landmarks reais…");
      const saved = await kinua.media(media.id);
      const result = await pose.detect(await createImageBitmap(saved));
      if (!result.landmarks.length)
        throw new Error(
          "Não foi possível detectar um corpo nesta captura. A imagem foi salva; repita com melhor enquadramento.",
        );
      setStage("Calculando e salvando medidas…");
      const updated = await kinua.analyze(assessment.id, {
        media_id: media.id,
        provider: "MediaPipePoseProvider",
        provider_version: result.provider_version,
        landmarks: result.landmarks,
        camera_level_confirmed: level,
        view_confirmed: plane,
      });
      onSaved(updated);
      setPhoto(null);
      setHint(
        "Captura salva. Selecione a próxima vista ou revise os resultados.",
      );
      const next = nextView(view);
      if (next) selectView(next);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
      setStage("");
    }
  }

  return {
    video,
    canvas,
    live,
    busy,
    error,
    hint,
    stage,
    photo,
    view,
    selectView,
    level,
    setLevel,
    plane,
    setPlane,
    fps,
    setFps,
    start,
    stop,
    capture,
    upload,
    discard,
    analyze,
  };
}
