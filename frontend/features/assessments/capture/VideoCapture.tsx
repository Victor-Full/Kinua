"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, Square, Upload } from "lucide-react";
import type { Assessment, ROMPreviewInput } from "@/engines/api/types";
import { videoFileError } from "@/engines/media/files";
import ROMLive from "@/features/rom/ROMLive";
import { useVideoRecorder } from "@/shared/hooks/useVideoRecorder";
import { useUnsavedGuard } from "@/shared/providers/UnsavedChanges";
import { Button } from "@/shared/ui/Button";
import { Badge, ErrorMessage } from "@/shared/ui/feedback";
import { FileButton } from "@/shared/ui/Field";
import JobCard from "./JobCard";
import { useVideoJobs } from "./useVideoJobs";
import VideoGuide, { type VideoSettings } from "./VideoGuide";

function initialView(assessment: Assessment): ROMPreviewInput["view"] {
  if (assessment.rom_session?.definition.plane !== "sagittal")
    return "anterior";
  return assessment.side === "left" ? "lateral_left" : "lateral_right";
}

export default function VideoCapture({
  assessment,
  onSaved,
}: {
  assessment: Assessment;
  onSaved: (a: Assessment) => void;
}) {
  const [settings, setSettings] = useState<VideoSettings>(() => ({
    view: initialView(assessment),
    fps: 5,
    level: false,
    plane: false,
  }));
  const [clip, setClip] = useState<{ file: File; url: string } | null>(null);
  // Já enviado: continua na tela, mas não pode ser processado de novo.
  const [sent, setSent] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const queue = useVideoJobs(assessment, onSaved);
  const recorder = useVideoRecorder({
    onFile: selectFile,
    onError: queue.setError,
  });
  const { video, detach, recording, opening, seconds, record, stop } = recorder;
  const rom = assessment.rom_session?.definition;
  const busy = queue.busy || opening;
  const locked = busy || queue.active || recording;
  // Até ser enviado, o vídeo só existe no navegador.
  const unsent = !!clip && !sent;
  useUnsavedGuard(recording || unsent);
  const confirmed = settings.plane && settings.level;

  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip.url);
    },
    [clip],
  );
  function selectFile(file: File) {
    const refused = videoFileError(file);
    queue.setError(refused ?? "");
    setSent(false);
    setClip(refused ? null : { file, url: URL.createObjectURL(file) });
    if (!refused) detach();
  }
  function startRecording() {
    queue.setError("");
    setClip(null);
    void record();
  }
  async function submit() {
    const { view, fps, level, plane } = settings;
    if (!clip || !level || !plane) return;
    setSent(
      await queue.submit(clip.file, view, {
        fps,
        camera_level_confirmed: level,
        view_confirmed: plane,
      }),
    );
  }
  return (
    <div className="capture-layout">
      <section className="panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">ANÁLISE DE MOVIMENTO</span>
            <h2>Vídeo da avaliação</h2>
          </div>
          <Badge>
            {recording ? `Gravando · ${seconds}s` : "Até 60 segundos"}
          </Badge>
        </div>
        <div className="video-stage">
          <video
            ref={video}
            src={clip?.url}
            controls={!!clip}
            muted
            playsInline
          />
          {rom && recording && <canvas ref={canvas} />}
          {!clip && !recording && (
            <div className="video-placeholder">
              <Camera size={36} />
              <p>Grave ou envie um vídeo do movimento.</p>
            </div>
          )}
        </div>
        {rom && recording && (
          <ROMLive
            video={video}
            canvas={canvas}
            config={rom}
            side={assessment.side as ROMPreviewInput["side"]}
            view={settings.view}
            confirmed={confirmed}
          />
        )}
        <div className="button-row">
          {recording ? (
            <Button disabled={!recorder.canStop} onClick={stop}>
              <Square size={16} />
              Parar gravação
            </Button>
          ) : (
            <Button
              variant="secondary"
              disabled={locked || (!!rom && !confirmed)}
              onClick={startRecording}
            >
              <Camera size={17} />
              Gravar movimento
            </Button>
          )}
          {unsent && (
            <Button
              variant="ghost"
              disabled={locked}
              onClick={() => setClip(null)}
            >
              Descartar vídeo
            </Button>
          )}
          <FileButton
            accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
            disabled={locked}
            onSelect={selectFile}
          >
            <Upload size={17} />
            Enviar vídeo
          </FileButton>
        </div>
        {queue.jobs.map((j) => (
          <JobCard
            key={j.id}
            job={j}
            disabled={locked}
            onCancel={() => void queue.cancel(j.id)}
            onRetry={() => void queue.retry(j)}
            onOpen={() => void queue.open()}
          />
        ))}
        <ErrorMessage message={queue.error} />
      </section>
      <VideoGuide
        assessment={assessment}
        settings={settings}
        onChange={(part) => setSettings((old) => ({ ...old, ...part }))}
        ready={unsent}
        busy={busy}
        locked={locked}
        stage={queue.stage}
        onSubmit={submit}
      />
    </div>
  );
}
