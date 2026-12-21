"use client";
import { useState, type RefObject } from "react";
import { kinua } from "@/engines/api/endpoints";
import { errorMessage } from "@/engines/http/errors";
import { sideLabels } from "@/engines/domain/labels";
import { formatDegrees, formatPercent } from "@/engines/domain/formatters";
import type {
  Measurement,
  ROMDefinition,
  ROMPreviewInput,
} from "@/engines/api/types";
import { frameBrightness } from "@/shared/media/frame";
import { usePoseLoop } from "@/shared/hooks/usePoseLoop";

/** Prévia durante a gravação: montar inicia, desmontar encerra. */
export default function ROMLive({
  video,
  canvas,
  config,
  side,
  view,
  confirmed,
}: {
  video: RefObject<HTMLVideoElement | null>;
  canvas: RefObject<HTMLCanvasElement | null>;
  config: ROMDefinition;
  side: ROMPreviewInput["side"];
  view: ROMPreviewInput["view"];
  confirmed: boolean;
}) {
  const [measures, setMeasures] = useState<Measurement[]>([]),
    [maxima, setMaxima] = useState<Record<string, number>>({}),
    [error, setError] = useState(""),
    [messages, setMessages] = useState<string[]>([]);
  usePoseLoop({
    video,
    canvas,
    active: true,
    fps: 3,
    async onPose(pose, source, isCurrent) {
      if (!confirmed) {
        setMessages(["Confirme o plano e o nivelamento antes de medir."]);
        setMeasures([]);
        return;
      }
      const data = await kinua.previewROM({
        movement: config.movement,
        side,
        view,
        landmarks: pose.landmarks,
        width: source.videoWidth,
        height: source.videoHeight,
        brightness: frameBrightness(source),
        plane_confirmed: true,
      });
      if (!isCurrent()) return;
      setMaxima((current) => {
        const next = { ...current };
        for (const { key, value } of data.measurements)
          if (value !== null) next[key] = Math.max(next[key] ?? value, value);
        return next;
      });
      setMeasures(data.measurements);
      setMessages(data.quality.messages);
      setError("");
    },
    onError(reason) {
      setError(errorMessage(reason));
      setMeasures([]);
      const c = canvas.current;
      c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    },
  });
  return (
    <div className="rom-live">
      <span className="eyebrow">ROM AO VIVO · PRÉVIA</span>
      <div className="button-row">
        {measures.map((m) => (
          <div key={m.key}>
            <strong>
              {sideLabels[m.details.side]}:{" "}
              {formatDegrees(m.value, "Indisponível")}
            </strong>
            <p className="small">
              Máximo na prévia: {maxima[m.key]?.toFixed(1) ?? "—"}° ·
              visibilidade {formatPercent(m.confidence)}
            </p>
          </div>
        ))}
      </div>
      {!measures.length && !error && <p>Detectando segmentos…</p>}
      {messages.map((m) => (
        <p className="small" key={m}>
          {m}
        </p>
      ))}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <p className="small muted">
        Prévia transitória. O vídeo será reprocessado para salvar medidas,
        landmarks, pico e qualidade com as versões do servidor.
      </p>
    </div>
  );
}
