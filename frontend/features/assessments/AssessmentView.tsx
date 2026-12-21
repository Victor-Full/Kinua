"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import type { Assessment } from "@/engines/api/types";
import { formatDateTime } from "@/engines/domain/formatters";
import {
  assessmentKindLabels,
  assessmentStatusLabels,
} from "@/engines/domain/labels";
import { errorMessage } from "@/engines/http/errors";
import Capture from "@/components/Capture";
import ProtocolWorkspace from "@/components/ProtocolWorkspace";
import Results from "@/components/Results";
import VideoCapture from "@/components/VideoCapture";
import { queries, storeAssessment } from "@/shared/api/queries";
import { useApiQuery } from "@/shared/hooks/useApiQuery";
import {
  useNavigate,
  useUnsavedChanges,
} from "@/shared/providers/UnsavedChanges";
import { routes } from "@/shared/routes";
import { Button } from "@/shared/ui/Button";
import { Badge, Loading, LoadError } from "@/shared/ui/feedback";

/** Use com `key={id}`: cada avaliação começa do zero. */
export default function AssessmentView({ id }: { id: string }) {
  const { data, error, isFetchedAfterMount, refetch } = useQuery({
    ...queries.assessment(id),
    // Abrir sempre busca a versão atual, mesmo que haja uma em memória.
    refetchOnMount: "always",
  });
  if (data && isFetchedAfterMount) return <OpenAssessment assessment={data} />;
  if (error)
    return <LoadError message={errorMessage(error)} onRetry={refetch} />;
  return <Loading>Carregando avaliação…</Loading>;
}

function OpenAssessment({ assessment }: { assessment: Assessment }) {
  const router = useRouter();
  const navigate = useNavigate();
  const client = useQueryClient();
  const { pending, setPending } = useUnsavedChanges();
  const patient = useApiQuery(queries.patients()).data?.find(
    (p) => p.id === assessment.patient_id,
  );
  const completed = assessment.status === "completed";
  const [tab, setTab] = useState<"capture" | "results">(
    assessment.analyses.length ? "results" : "capture",
  );
  // As telas internas salvam antes de chamar: aqui não há pendência a segurar.
  const open = (id: string) => router.push(routes.assessment(id));
  const store = (next: Assessment) => storeAssessment(client, next);
  const CaptureComponent = assessment.mode === "video" ? VideoCapture : Capture;
  return (
    <>
      <div className="assessment-heading">
        <div>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => navigate(routes.patient(assessment.patient_id))}
          >
            <ChevronLeft size={16} />
            Histórico
          </Button>
          <h1>{patient?.name || "Avaliação corporal"}</h1>
          <p>
            {assessmentKindLabels[assessment.kind]} ·{" "}
            {formatDateTime(assessment.created_at)}
          </p>
        </div>
        <Badge>{assessmentStatusLabels[assessment.status]}</Badge>
      </div>
      {assessment.protocol_parent_id && (
        <Button
          variant="text"
          disabled={pending}
          onClick={() =>
            navigate(routes.assessment(assessment.protocol_parent_id!))
          }
        >
          Voltar ao protocolo
        </Button>
      )}
      {assessment.assessment_protocol ? (
        <ProtocolWorkspace
          assessment={assessment}
          onOpen={open}
          onChanged={store}
          onPending={setPending}
        />
      ) : (
        <>
          <div
            className="analysis-tabs"
            role="group"
            aria-label="Etapa da avaliação"
          >
            {!completed && (
              <Button
                variant={tab === "capture" ? "selected" : "ghost"}
                disabled={pending}
                onClick={() => setTab("capture")}
              >
                01 Captura
              </Button>
            )}
            <Button
              variant={tab === "results" ? "selected" : "ghost"}
              onClick={() => setTab("results")}
            >
              02 Medidas e revisão <Badge>{assessment.analyses.length}</Badge>
            </Button>
          </div>
          {tab === "capture" && !completed ? (
            <CaptureComponent
              assessment={assessment}
              onSaved={(next) => {
                store(next);
                setTab("results");
              }}
            />
          ) : (
            <Results
              onPending={setPending}
              assessment={assessment}
              onChanged={store}
            />
          )}
        </>
      )}
    </>
  );
}
