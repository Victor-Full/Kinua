import { LoaderCircle, ScanLine } from "lucide-react";
import { Button } from "@/shared/ui/Button";
import { CheckboxField } from "@/shared/ui/Field";
import type { PhotoCapture } from "./usePhotoCapture";
import { views } from "./views";

/** Conferências obrigatórias antes de analisar. */
export default function CaptureGuide({
  capture: {
    live,
    busy,
    photo,
    hint,
    stage,
    view,
    level,
    setLevel,
    plane,
    setPlane,
    analyze,
  },
}: {
  capture: PhotoCapture;
}) {
  return (
    <aside className="capture-guide panel" aria-label="Qualidade da captura">
      <span className="eyebrow">QUALIDADE DA CAPTURA</span>
      <h2>Antes de medir</h2>
      <ol className="check-list">
        <li>Paciente centralizado, cabeça e pés visíveis.</li>
        <li>Iluminação uniforme, sem contraluz.</li>
        <li>Sem obstrução das articulações.</li>
        <li>Câmera estável, sem inclinação.</li>
      </ol>
      <div className="divider" />
      <CheckboxField
        checked={level}
        onChange={(e) => setLevel(e.target.checked)}
        disabled={busy}
      >
        Conferi o nivelamento da câmera.
      </CheckboxField>
      <CheckboxField
        checked={plane}
        onChange={(e) => setPlane(e.target.checked)}
        disabled={busy}
      >
        Confirmei a vista{" "}
        {views.find((v) => v.key === view)?.label.toLowerCase()}.
      </CheckboxField>
      <div className="info-box">
        <strong>Medição em 2D</strong>
        <p>
          Perspectiva e posição da câmera influenciam os valores. A análise não
          fornece diagnóstico.
        </p>
      </div>
      <Button
        fullWidth

        disabled={!photo || !level || !plane || busy}
        onClick={analyze}
      >
        {busy ? (
          <LoaderCircle className="spin" size={18} />
        ) : (
          <ScanLine size={18} />
        )}{" "}
        {stage || "Analisar e salvar captura"}
      </Button>
      <p className="muted small" aria-live="polite">
        {!live && hint}
      </p>
    </aside>
  );
}
