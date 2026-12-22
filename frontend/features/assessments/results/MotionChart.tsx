import type { Analysis } from "@/engines/api/types";
import { closestSample, linePath, valueRange } from "@/engines/domain/series";

const WIDTH = 900;
const LEFT = 40;
const PLOT = 820;
const BOTTOM = 180;
const HEIGHT = 140;
const OPPOSITE_DASH = "9 6";

/** Medida ao longo do tempo. Clicar leva ao quadro mais próximo. */
export default function MotionChart({
  frames,
  selected,
  primary,
  secondary,
  onSeek,
}: {
  frames: Analysis["frames"];
  selected: number;
  primary: (number | null)[];
  /** O lado oposto, quando a medida tem lado. */
  secondary: (number | null)[];
  onSeek: (index: number) => void;
}) {
  const lastTime = frames.at(-1)?.timestamp_ms || 1;
  const [low, high] = valueRange([...primary, ...secondary]);
  const span = Math.max(high - low, 1);
  const x = (index: number) =>
    LEFT + ((frames[index]?.timestamp_ms ?? 0) / lastTime) * PLOT;
  const y = (value: number) => BOTTOM - ((value - low) / span) * HEIGHT;
  return (
    <svg
      viewBox="0 0 900 220"
      className="motion-chart"
      role="img"
      aria-label="Medida ao longo do tempo; selecione um frame pelo controle acima"
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        const position = ((e.clientX - box.left) / box.width) * WIDTH;
        const ratio = Math.max(0, Math.min(1, (position - LEFT) / PLOT));
        onSeek(closestSample(frames, ratio * lastTime));
      }}
    >
      <line x1="40" x2="860" y1="180" y2="180" stroke="var(--line)" />
      <text x="4" y="45">
        {high.toFixed(1)}
      </text>
      <text x="4" y="180">
        {low.toFixed(1)}
      </text>
      <path
        d={linePath(primary, x, y)}
        stroke="var(--accent)"
        fill="none"
        strokeWidth="3"
      />
      <path
        d={linePath(secondary, x, y)}
        stroke="var(--chart-secondary)"
        fill="none"
        strokeWidth="2.5"
        // Tracejado: distingue o lado sem depender da cor.
        strokeDasharray={OPPOSITE_DASH}
      />
      <line
        x1={x(selected)}
        x2={x(selected)}
        y1="30"
        y2="185"
        stroke="var(--muted)"
      />
      <text x="40" y="211">
        0 s
      </text>
      <text x="810" y="211">
        {(lastTime / 1000).toFixed(1)} s
      </text>
    </svg>
  );
}

/** Amostra do traço de cada linha, para a legenda. */
export function LineSample({ opposite = false }: { opposite?: boolean }) {
  return (
    <svg width="28" height="8" aria-hidden>
      <line
        x1="0"
        x2="28"
        y1="4"
        y2="4"
        stroke={opposite ? "var(--chart-secondary)" : "var(--accent)"}
        strokeWidth="3"
        strokeDasharray={opposite ? OPPOSITE_DASH : undefined}
      />
    </svg>
  );
}
