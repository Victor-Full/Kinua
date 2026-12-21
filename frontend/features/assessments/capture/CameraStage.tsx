import { Camera, ScanLine } from "lucide-react";
import { Button } from "@/shared/ui/Button";
import type { PhotoCapture } from "./usePhotoCapture";

/** Câmera ao vivo com o esqueleto, a foto escolhida ou a orientação inicial. */
export default function CameraStage({
  capture: { video, canvas, live, photo, hint, busy, start },
}: {
  capture: PhotoCapture;
}) {
  return (
    <div className="camera-stage">
      <video ref={video} muted playsInline className={live ? "" : "hidden"} />
      <canvas ref={canvas} className={"skeleton " + (live ? "" : "hidden")} />
      {photo && <img src={photo.url} alt="Imagem capturada para avaliação" />}
      {!live && !photo && (
        <div className="camera-empty">
          <div className="scan-icon">
            <ScanLine size={44} />
          </div>
          <h2>Enquadre o corpo inteiro</h2>
          <p>
            Inclua a cabeça e os pés, com iluminação uniforme.
            <br />
            Use uma câmera estável e aproximadamente nivelada.
          </p>
          <Button onClick={start} disabled={busy}>
            <Camera size={18} />
            Abrir câmera
          </Button>
          <span>As imagens só são enviadas quando você escolhe analisar.</span>
        </div>
      )}
      {live && <span className="stage-label">{hint}</span>}
    </div>
  );
}
