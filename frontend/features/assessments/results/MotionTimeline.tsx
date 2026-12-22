"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Analysis } from "@/engines/api/types";
import { closestSample, oppositeKey } from "@/engines/domain/series";
import { drawSkeleton } from "@/vision/draw";
import { Button } from "@/shared/ui/Button";
import { SelectField, TextField } from "@/shared/ui/Field";
import { Badge } from "@/shared/ui/feedback";
import MotionChart, { LineSample } from "./MotionChart";

const phases: Record<string, string> = {
  sampled: "Amostra ROM",
  movement_start: "Início do movimento",
  initial: "Inicial",
  descending: "Descida",
  ascending: "Subida",
  maximum: "Maior amplitude",
  final: "Final",
  raising: "Elevação",
  lowering: "Retorno",
  unknown: "Indeterminada",
  insufficient_excursion: "Excursão insuficiente",
};
export default function MotionTimeline({
  analysis,
  selected,
  onSelect,
}: {
  analysis: Analysis;
  selected: number;
  onSelect: (n: number) => void;
}) {
  const video = useRef<HTMLVideoElement>(null),
    overlay = useRef<HTMLCanvasElement>(null),
    synchronized = useRef<number | null>(null);
  const measurable = analysis.measurements.filter((m) => m.value !== null);
  const frames = analysis.frames;
  const [key, setKey] = useState(
    () =>
      (
        measurable.find((m) => m.key === analysis.motion?.signal) ??
        measurable[0]
      )?.key ?? "",
  );
  const metric = analysis.measurements.find((m) => m.key === key);
  const frame = frames[selected] || frames[0];
  useEffect(() => {
    if (overlay.current && frame)
      drawSkeleton(
        overlay.current,
        frame.landmarks,
        analysis.media.width,
        analysis.media.height,
      );
  }, [frame, analysis]);
  function seek(index: number) {
    onSelect(index);
    if (video.current)
      video.current.currentTime = frames[index].timestamp_ms / 1000;
  }
  function sync() {
    if (!video.current) return;
    const time = video.current.currentTime * 1000;
    const closest = closestSample(frames, time);
    synchronized.current = closest;
    onSelect(closest);
  }
  const follow = useEffectEvent((index: number) => {
    if (synchronized.current === index) {
      synchronized.current = null;
      return;
    }
    if (!video.current || !frame) return;
    const time = frame.timestamp_ms / 1000;
    if (Math.abs(video.current.currentTime - time) <= 0.12) return;
    video.current.pause();
    video.current.currentTime = time;
  });
  // Escolher um pico nos registros também leva o vídeo até ele.
  useEffect(() => follow(selected), [selected]);
  const partner = oppositeKey(key);
  const values = (metricKey: string) =>
    frames.map((f) => f.measurements?.values?.[metricKey] ?? null);
  const primary = values(key),
    secondary = partner ? values(partner) : [];
  if (!frames.length) {
    return (
      <section className="panel motion-panel motion-timeline">
        <div className="section-heading">
          <div>
            <span className="eyebrow">SÉRIE TEMPORAL</span>
            <h2>Vídeo e medidas sincronizados</h2>
          </div>
        </div>
        <p className="muted" role="status">
          Carregando série temporal…
        </p>
      </section>
    );
  }

  return (
    <section className="panel motion-panel motion-timeline">
      <div className="section-heading">
        <div>
          <span className="eyebrow">SÉRIE TEMPORAL</span>
          <h2>Vídeo e medidas sincronizados</h2>
        </div>
        {!analysis.motion?.rom && (
          <Badge>
            {analysis.motion?.phase_detection?.cycles.filter((c) => c.complete)
              .length || 0}{" "}
            ciclos completos · experimental
          </Badge>
        )}
      </div>
      <div className="motion-layout">
        <div className="video-stage">
          <video
            ref={video}
            src={"/api/media/" + analysis.media_id}
            controls
            muted
            playsInline
            onTimeUpdate={sync}
          />
          <canvas ref={overlay} />
        </div>
        <div>
          <SelectField
            label="Parâmetro"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          >
            {measurable.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </SelectField>
          <div className="phase-card">
            <span>
              Frame {frame?.frame_index} ·{" "}
              {(frame?.timestamp_ms / 1000).toFixed(2)} s
            </span>
            <strong>{phases[frame?.phase] || "Indeterminada"}</strong>
            <p>
              {primary[selected] === null
                ? "Medida indisponível neste frame"
                : `${primary[selected]?.toFixed(1)} ${metric?.unit || ""}`}
            </p>
          </div>
          <p className="small muted">
            Variação temporal:{" "}
            {frame.measurements?.velocity?.[key] != null
              ? `${frame.measurements.velocity[key].toFixed(2)} ${metric?.unit}/s`
              : "indisponível nesta amostra"}
          </p>
          {partner &&
            primary[selected] != null &&
            secondary[selected] != null && (
              <p className="small muted">
                Diferença D − E neste instante:{" "}
                {(
                  (key.startsWith("right_") ? 1 : -1) *
                  (primary[selected]! - secondary[selected]!)
                ).toFixed(2)}{" "}
                {metric?.unit}
              </p>
            )}
          <p className="small muted">
            Skeleton da amostra mais próxima. Intervalo alvo:{" "}
            {1000 / (analysis.motion?.target_fps || 5)} ms. Lacunas não são
            interpoladas.
          </p>
          <p className="small muted">{analysis.motion?.phase_limitations}</p>
        </div>
      </div>
      <TextField
        label="Frame da análise"
        type="range"
        min={0}
        max={analysis.frames.length - 1}
        value={selected}
        onChange={(e) => seek(Number(e.target.value))}
      />
      <div className="chart-legend">
        <span>
          <LineSample /> {metric?.label}
        </span>
        {partner && secondary.some((v) => v !== null) && (
          <span className="opposite">
            <LineSample opposite />{" "}
            {analysis.measurements.find((m) => m.key === partner)?.label ??
              "Lado oposto"}
          </span>
        )}
        <span>Unidade: {metric?.unit}</span>
      </div>
      <MotionChart
        frames={frames}
        selected={frames[selected] ? selected : 0}
        primary={primary}
        secondary={secondary}
        onSeek={seek}
      />
      <div className="button-row">
        {analysis.motion?.phase_detection?.events.map((event, i) => (
          <Button
            variant="secondary"

            key={i}
            onClick={() => seek(event.index)}
          >
            {phases[event.type] || "Início"} ·{" "}
            {(event.timestamp_ms / 1000).toFixed(1)} s
          </Button>
        ))}
      </div>
    </section>
  );
}
