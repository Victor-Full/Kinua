import { LoaderCircle, Play } from "lucide-react";
import type {
  Assessment,
  ROMPreviewInput,
  VideoJobInput,
} from "@/engines/api/types";
import { Button } from "@/shared/ui/Button";
import { CheckboxField, SelectField } from "@/shared/ui/Field";

export type VideoSettings = {
  view: ROMPreviewInput["view"];
  fps: NonNullable<VideoJobInput["fps"]>;
  level: boolean;
  plane: boolean;
};
type Movement = NonNullable<Assessment["rom_session"]>["definition"];

const sideNames: Record<string, string> = {
  right: "direito",
  left: "esquerdo",
};

/** Ajustes e conferências obrigatórias antes de processar o vídeo. */
export default function VideoGuide({
  assessment,
  settings,
  onChange,
  ready,
  busy,
  locked,
  stage,
  onSubmit,
}: {
  assessment: Assessment;
  settings: VideoSettings;
  onChange: (part: Partial<VideoSettings>) => void;
  /** Há um vídeo escolhido. */
  ready: boolean;
  busy: boolean;
  locked: boolean;
  stage: string;
  onSubmit: () => void;
}) {
  const { level, plane } = settings;
  const rom = assessment.rom_session?.definition;
  return (
    <aside className="panel capture-guide" aria-label="Protocolo de captura">
      <span className="eyebrow">PROTOCOLO DE CAPTURA</span>
      <h2>Uma pessoa, câmera fixa</h2>
      {rom && <MovementInfo rom={rom} side={assessment.side} />}
      <p className="small muted">
        Comece parado por um segundo, execute o movimento e termine parado.
        Inclua cabeça, mãos e pés.
      </p>
      <SelectField
        label="Vista do vídeo"
        value={settings.view}
        onChange={(e) =>
          onChange({
            view: e.target.value as VideoSettings["view"],
            plane: false,
          })
        }
        disabled={locked || !!rom}
      >
        <option value="anterior">Anterior</option>
        <option value="posterior">Posterior</option>
        <option value="lateral_right">Lateral direita</option>
        <option value="lateral_left">Lateral esquerda</option>
      </SelectField>
      <SelectField
        label="Amostragem"
        value={settings.fps}
        onChange={(e) =>
          onChange({ fps: Number(e.target.value) as VideoSettings["fps"] })
        }
        disabled={locked}
      >
        <option value={2}>2 quadros por segundo</option>
        <option value={5}>5 quadros por segundo</option>
        <option value={10}>10 quadros por segundo</option>
      </SelectField>
      <CheckboxField
        checked={level}
        onChange={(e) => onChange({ level: e.target.checked })}
        disabled={locked}
      >
        Conferi a câmera fixa e nivelada.
      </CheckboxField>
      <CheckboxField
        checked={plane}
        onChange={(e) => onChange({ plane: e.target.checked })}
        disabled={locked}
      >
        Confirmei o plano do movimento.
      </CheckboxField>
      <div className="info-box">
        <strong>O plano limita a medida</strong>
        <p>
          Use vista lateral para flexão de joelho. A vista frontal mostra
          projeções D/E, pelve e tronco. Fases são experimentais.
        </p>
      </div>
      <Button
        fullWidth

        disabled={!ready || locked || !plane || !level}
        onClick={onSubmit}
      >
        {busy ? (
          <LoaderCircle size={17} className="spin" />
        ) : (
          <Play size={17} />
        )}{" "}
        {stage || "Processar vídeo"}
      </Button>
    </aside>
  );
}

function MovementInfo({ rom, side }: { rom: Movement; side: string }) {
  return (
    <div className="info-box">
      <strong>{rom.name}</strong>
      <p>{rom.instructions}</p>
      <p>
        Plano {rom.plane === "frontal" ? "frontal" : "sagital"} · lado{" "}
        {sideNames[side] ?? "bilateral"}.
      </p>
    </div>
  );
}
