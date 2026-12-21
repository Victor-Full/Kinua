import { useEffect, useEffectEvent, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { kinua } from "@/engines/api/endpoints";
import type {
  Assessment,
  ProcessingJob,
  ROMPreviewInput,
  VideoJobInput,
} from "@/engines/api/types";
import { queries } from "@/shared/api/queries";
import { useApiAction } from "@/shared/hooks/useApiMutation";
import { useApiQuery } from "@/shared/hooks/useApiQuery";

const POLLING = 1500;

export const isActive = (job: ProcessingJob) =>
  job.state === "pending" || job.state === "running";

/** Fila de processamento de vídeo da avaliação, acompanhada até o resultado. */
export function useVideoJobs(
  assessment: Assessment,
  onSaved: (assessment: Assessment) => void,
) {
  const client = useQueryClient();
  const query = queries.jobs(assessment.id);
  const { data: jobs = [], error: jobsError } = useApiQuery({
    ...query,
    initialData: assessment.jobs,
    refetchInterval: ({ state }) =>
      state.data?.some(isActive) ? POLLING : false,
    refetchIntervalInBackground: true,
  });
  const { run, busy, error, setError } = useApiAction();
  const [stage, setStage] = useState("");

  const open = () =>
    run(async () => onSaved(await kinua.assessment(assessment.id)));
  const openResults = useEffectEvent(open);
  const finished = jobs.some(
    (job) =>
      job.state === "succeeded" &&
      !assessment.analyses.some((a) => a.media_id === job.media_id),
  );
  useEffect(() => {
    if (finished) void openResults();
  }, [finished]);

  async function keep(job: ProcessingJob) {
    // Uma consulta em andamento ainda não conhece este processamento.
    await client.cancelQueries({ queryKey: query.queryKey });
    client.setQueryData(query.queryKey, (old = []) =>
      old.some((j) => j.id === job.id)
        ? old.map((j) => (j.id === job.id ? job : j))
        : [...old, job],
    );
  }
  async function submit(
    file: File,
    view: ROMPreviewInput["view"],
    options: Omit<VideoJobInput, "media_id">,
  ): Promise<boolean> {
    const sent = await run(async () => {
      setStage("Enviando e verificando vídeo…");
      const media = await kinua.uploadVideo(assessment.id, file, view);
      await keep(
        await kinua.createJob(assessment.id, {
          ...options,
          media_id: media.id,
        }),
      );
    });
    setStage("");
    return sent;
  }
  const cancel = (id: string) =>
    run(async () => {
      await kinua.cancelJob(id);
      await client.invalidateQueries({ queryKey: query.queryKey });
    });
  const retry = (job: ProcessingJob) =>
    run(async () =>
      keep(
        await kinua.createJob(assessment.id, {
          ...job.options,
          media_id: job.media_id,
        }),
      ),
    );

  return {
    jobs,
    active: jobs.some(isActive),
    busy,
    stage,
    error: error || jobsError,
    setError,
    submit,
    cancel,
    retry,
    open,
  };
}
