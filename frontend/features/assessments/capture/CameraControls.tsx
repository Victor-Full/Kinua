import { Camera, CameraOff, Upload } from "lucide-react";
import { Button } from "@/shared/ui/Button";
import { FileButton, SelectField } from "@/shared/ui/Field";
import type { PhotoCapture } from "./usePhotoCapture";

export default function CameraControls({
  capture: {
    live,
    busy,
    photo,
    fps,
    setFps,
    start,
    stop,
    capture,
    upload,
    discard,
  },
}: {
  capture: PhotoCapture;
}) {
  return (
    <div className="capture-controls">
      <div className="button-row">
        {live ? (
          <>
            <Button onClick={capture} disabled={busy}>
              <Camera size={17} />
              Capturar imagem
            </Button>
            <Button variant="secondary" onClick={stop}>
              <CameraOff size={17} />
              Desligar
            </Button>
          </>
        ) : photo ? (
          <>
            <Button variant="secondary" onClick={start} disabled={busy}>
              Refazer com câmera
            </Button>
            <Button variant="ghost" onClick={discard} disabled={busy}>
              Descartar foto
            </Button>
          </>
        ) : null}
        <FileButton
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onSelect={(file) => void upload(file)}
        >
          <Upload size={17} />
          Enviar foto
        </FileButton>
      </div>
      <SelectField
        className="fps-label"
        label="Análise ao vivo"
        value={fps}
        onChange={(e) => setFps(Number(e.target.value))}
      >
        <option value={2}>2 FPS</option>
        <option value={5}>5 FPS</option>
        <option value={10}>10 FPS</option>
      </SelectField>
    </div>
  );
}
