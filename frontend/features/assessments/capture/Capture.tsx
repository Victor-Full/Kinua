"use client";
import { Check } from "lucide-react";
import type { Assessment } from "@/engines/api/types";
import { Button } from "@/shared/ui/Button";
import { Badge, ErrorMessage } from "@/shared/ui/feedback";
import CameraControls from "./CameraControls";
import CameraStage from "./CameraStage";
import CaptureGuide from "./CaptureGuide";
import { usePhotoCapture } from "./usePhotoCapture";
import { views } from "./views";

export default function Capture({
  assessment,
  onSaved,
}: {
  assessment: Assessment;
  onSaved: (a: Assessment) => void;
}) {
  const capture = usePhotoCapture(assessment, onSaved);
  return (
    <section className="capture-layout">
      <div className="capture-main panel">
        <div className="capture-toolbar">
          <span className="eyebrow">CAPTURA GUIADA</span>
          <Badge tone={capture.live ? "live" : undefined}>
            {capture.live ? "CÂMERA ATIVA" : "FOTO / CÂMERA"}
          </Badge>
        </div>
        <div className="view-tabs" role="group" aria-label="Vista da captura">
          {views.map(({ key, label }, i) => (
            <Button
              key={key}
              variant={capture.view === key ? "selected" : "ghost"}
              aria-pressed={capture.view === key}
              disabled={capture.busy}
              onClick={() => capture.selectView(key)}
            >
              <span>{i + 1}</span>
              {label}
              {assessment.analyses.some((a) => a.media.view === key) && (
                <Check size={14} role="img" aria-label="capturada" />
              )}
            </Button>
          ))}
        </div>
        <CameraStage capture={capture} />
        <CameraControls capture={capture} />
        <ErrorMessage message={capture.error} />
      </div>
      <CaptureGuide capture={capture} />
    </section>
  );
}
