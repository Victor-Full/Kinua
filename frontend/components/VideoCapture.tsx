"use client";
import {
  recordingExtension,
  recordingMime,
  videoFileError,
} from "@/engines/media/files";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Camera, Square, Upload, Play, LoaderCircle } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { kinua } from "@/engines/api/endpoints";
import { errorMessage } from "@/engines/http/errors";
import type {
  Assessment,
  ProcessingJob,
  ROMPreviewInput,
  VideoJobInput,
} from "@/engines/api/types";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import { useCamera } from "@/shared/hooks/useCamera";
import { queries } from "@/shared/api/queries";
import ROMLive from "./ROMLive";
const isActive = (job: ProcessingJob) =>
  ["pending", "running"].includes(job.state);
export default function VideoCapture({
  assessment,
  onSaved,
}: {
  assessment: Assessment;
  onSaved: (a: Assessment) => void;
}) {
  const [view, setView] = useState<ROMPreviewInput["view"]>(
      assessment.rom_session?.definition.plane === "sagittal"
        ? assessment.side === "left"
          ? "lateral_left"
          : "lateral_right"
        : "anterior",
    ),
    [fps, setFps] = useState<NonNullable<VideoJobInput["fps"]>>(5),
    [level, setLevel] = useState(false),
    [plane, setPlane] = useState(false),
    [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState(""),
    [recording, setRecording] = useState(false),
    [seconds, setSeconds] = useState(0),
    [opening, setOpening] = useState(false),
    [stage, setStage] = useState("");
  const { video, open, close, detach } = useCamera();
  const canvas = useRef<HTMLCanvasElement>(null),
    recorder = useRef<MediaRecorder | null>(null),
    timer = useRef<ReturnType<typeof setInterval> | null>(null),
    mounted = useRef(true);
  const client = useQueryClient();
  const jobsQuery = queries.jobs(assessment.id);
  const { data: jobs = [], error: jobsError } = useApiQuery({
    ...jobsQuery,
    initialData: assessment.jobs,
    refetchInterval: (query) =>
      query.state.data?.some(isActive) ? 1500 : false,
    refetchIntervalInBackground: true,
  });
  const active = jobs.some(isActive);
  const { run, busy: acting, error: actionError, setError } = useApiAction();
  const busy = acting || opening,
    error = actionError || jobsError;
  const openResults = useEffectEvent(() =>
    run(async () => onSaved(await kinua.assessment(assessment.id))),
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearInterval(timer.current);
      if (recorder.current?.state === "recording") recorder.current.stop();
    };
  }, []);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const finished = jobs.some(
    (j) =>
      j.state === "succeeded" &&
      !assessment.analyses.some((a) => a.media_id === j.media_id),
  );
  useEffect(() => {
    if (finished) void openResults();
  }, [finished]);
  function selectFile(f: File) {
    setFile(null);
    setPreview("");
    setError("");
    const refused = videoFileError(f);
    if (refused) {
      setError(refused);
      return;
    }
    setFile(f);
    setPreview(URL.createObjectURL(f));
    detach();
  }
  function stop() {
    if (recorder.current?.state === "recording") recorder.current.stop();
    if (timer.current) clearInterval(timer.current);
    close();
    setRecording(false);
  }
  async function record() {
    setError("");
    setOpening(true);
    setPreview("");
    setFile(null);
    try {
      const unavailable =
        "Gravação indisponível. Use HTTPS/localhost ou envie um vídeo.";
      if (!window.MediaRecorder) throw new Error(unavailable);
      const stream = await open({
        unavailable,
        onDisconnect() {
          stop();
          setError(
            "A câmera foi desconectada. Confira a gravação antes de continuar.",
          );
        },
      });
      if (!stream) return;
      const mime = recordingMime((m) => MediaRecorder.isTypeSupported(m));
      if (!mime)
        throw new Error("Navegador sem formato compatível de gravação.");
      const parts: Blob[] = [];
      recorder.current = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: 2500000,
      });
      recorder.current.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      recorder.current.onerror = () => {
        stop();
        setError("Falha na gravação. Confira a câmera e tente novamente.");
      };
      recorder.current.onstop = () => {
        if (mounted.current) {
          const ext = recordingExtension(mime);
          selectFile(new File(parts, "captura." + ext, { type: mime }));
        }
      };
      recorder.current.start();
      setRecording(true);
      setSeconds(0);
      let elapsed = 0;
      timer.current = setInterval(() => {
        elapsed++;
        setSeconds(elapsed);
        if (elapsed >= 60) stop();
      }, 1000);
    } catch (e) {
      stop();
      setError(errorMessage(e));
    } finally {
      setOpening(false);
    }
  }
  async function keepJob(job: ProcessingJob) {
    // Uma consulta em andamento ainda não conhece este processamento.
    await client.cancelQueries({ queryKey: jobsQuery.queryKey });
    client.setQueryData(jobsQuery.queryKey, (old = []) =>
      old.some((j) => j.id === job.id)
        ? old.map((j) => (j.id === job.id ? job : j))
        : [...old, job],
    );
  }
  async function submit() {
    if (!file || !level || !plane) return;
    await run(async () => {
      setStage("Enviando e verificando vídeo…");
      const media = await kinua.uploadVideo(assessment.id, file, view);
      await keepJob(
        await kinua.createJob(assessment.id, {
          media_id: media.id,
          fps,
          camera_level_confirmed: level,
          view_confirmed: plane,
        }),
      );
      setFile(null);
    });
    setStage("");
  }
  const cancel = (id: string) =>
    run(async () => {
      await kinua.cancelJob(id);
      await client.invalidateQueries({ queryKey: jobsQuery.queryKey });
    });
  const retry = (job: ProcessingJob) =>
    run(async () =>
      keepJob(
        await kinua.createJob(assessment.id, {
          ...job.options,
          media_id: job.media_id,
        }),
      ),
    );
  return (
    <div className="capture-layout">
      <section className="panel">
        <div className="section-heading">
          <div>
            <span className="eyebrow">ANÁLISE DE MOVIMENTO</span>
            <h2>Vídeo da avaliação</h2>
          </div>
          <span className="badge">
            {recording ? `Gravando · ${seconds}s` : "Até 60 segundos"}
          </span>
        </div>
        <div className="video-stage">
          <video
            ref={video}
            src={preview || undefined}
            controls={!!preview}
            muted
            playsInline
          />
          {assessment.rom_session && recording && <canvas ref={canvas} />}
          {!preview && !recording && (
            <div className="video-placeholder">
              <Camera size={36} />
              <p>Grave ou envie um vídeo do movimento.</p>
            </div>
          )}
        </div>
        {assessment.rom_session && recording && (
          <ROMLive
            video={video}
            canvas={canvas}
            config={assessment.rom_session.definition}
            side={assessment.side as ROMPreviewInput["side"]}
            view={view}
            confirmed={plane && level}
          />
        )}
        <div className="button-row">
          {recording ? (
            <button onClick={stop}>
              <Square size={16} />
              Parar gravação
            </button>
          ) : (
            <button
              className="secondary"
              disabled={
                busy ||
                active ||
                (!!assessment.rom_session && (!plane || !level))
              }
              onClick={record}
            >
              <Camera size={17} />
              Gravar movimento
            </button>
          )}
          <label className="button secondary upload">
            <Upload size={17} />
            Enviar vídeo
            <input
              type="file"
              accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
              disabled={busy || active || recording}
              onChange={(e) => {
                if (e.target.files?.[0]) selectFile(e.target.files[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        {jobs.map((j) => (
          <div className="job-card" key={j.id}>
            <div className="section-heading">
              <strong>
                {
                  (
                    {
                      pending: "Na fila",
                      running: "Processando vídeo",
                      succeeded: "Análise salva",
                      failed: "Não foi possível analisar",
                      cancelled: "Cancelado",
                    } as Record<string, string>
                  )[j.state]
                }
              </strong>
              {["pending", "running"].includes(j.state) && (
                <button className="ghost" onClick={() => cancel(j.id)}>
                  Cancelar processamento
                </button>
              )}
            </div>
            <div className="progress">
              <span style={{ width: j.progress * 100 + "%" }} />
            </div>
            {j.error && <p className="error">{j.error}</p>}
            {["failed", "cancelled"].includes(j.state) && (
              <button
                className="secondary"
                disabled={busy || active || recording}
                onClick={() => retry(j)}
              >
                Tentar novamente
              </button>
            )}
            {j.state === "pending" && (
              <p className="small muted">
                Aguardando o processador de vídeos. Você pode sair desta tela e
                acompanhar pelo histórico.
              </p>
            )}
            {j.state === "succeeded" && (
              <button
                className="text-button"
                onClick={() =>
                  run(async () =>
                    onSaved(await kinua.assessment(assessment.id)),
                  )
                }
              >
                Abrir resultados
              </button>
            )}
          </div>
        ))}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </section>
      <aside className="panel capture-guide">
        <span className="eyebrow">PROTOCOLO DE CAPTURA</span>
        <h3>Uma pessoa, câmera fixa</h3>
        {assessment.rom_session && (
          <div className="info-box">
            <strong>{assessment.rom_session.definition.name}</strong>
            <p>{assessment.rom_session.definition.instructions}</p>
            <p>
              Plano{" "}
              {assessment.rom_session.definition.plane === "frontal"
                ? "frontal"
                : "sagital"}{" "}
              · lado{" "}
              {assessment.side === "right"
                ? "direito"
                : assessment.side === "left"
                  ? "esquerdo"
                  : "bilateral"}
              .
            </p>
          </div>
        )}
        <p className="small muted">
          Comece parado por um segundo, execute o movimento e termine parado.
          Inclua cabeça, mãos e pés.
        </p>
        <label>
          Vista do vídeo
          <select
            value={view}
            onChange={(e) => {
              setView(e.target.value as typeof view);
              setPlane(false);
            }}
            disabled={busy || active || recording || !!assessment.rom_session}
          >
            <option value="anterior">Anterior</option>
            <option value="posterior">Posterior</option>
            <option value="lateral_right">Lateral direita</option>
            <option value="lateral_left">Lateral esquerda</option>
          </select>
        </label>
        <label>
          Amostragem
          <select
            value={fps}
            onChange={(e) => setFps(Number(e.target.value) as typeof fps)}
            disabled={busy || active || recording}
          >
            <option value={2}>2 quadros por segundo</option>
            <option value={5}>5 quadros por segundo</option>
            <option value={10}>10 quadros por segundo</option>
          </select>
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={level}
            onChange={(e) => setLevel(e.target.checked)}
            disabled={busy || active || recording}
          />
          Conferi a câmera fixa e nivelada.
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={plane}
            onChange={(e) => setPlane(e.target.checked)}
            disabled={busy || active || recording}
          />
          Confirmei o plano do movimento.
        </label>
        <div className="info-box">
          <strong>O plano limita a medida</strong>
          <p>
            Use vista lateral para flexão de joelho. A vista frontal mostra
            projeções D/E, pelve e tronco. Fases são experimentais.
          </p>
        </div>
        <button
          className="full"
          disabled={!file || busy || active || recording || !plane || !level}
          onClick={submit}
        >
          {busy ? (
            <LoaderCircle size={17} className="spin" />
          ) : (
            <Play size={17} />
          )}{" "}
          {stage || "Processar vídeo"}
        </button>
      </aside>
    </div>
  );
}
