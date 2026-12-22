import type {
  Analysis,
  Assessment,
  ProcessingJob,
  ProtocolRun,
  ProtocolStep,
  ROMDefinition,
} from "@/engines/api/types";

export const assessment: Assessment = {
  id: "a1",
  patient_id: "p1",
  kind: "postural",
  mode: "photo",
  protocol: "static",
  side: "bilateral",
  status: "review",
  notes: "",
  conclusion: "",
  created_at: "2026-12-01T12:00:00",
  assessment_protocol: null,
  protocol_parent_id: null,
  rom_session: null,
  jobs: [],
  analyses: [],
};

const measurement = (
  key: string,
  label: string,
  value: number | null,
): Analysis["measurements"][number] => ({
  id: key,
  key,
  label,
  value,
  unit: "°",
  confidence: 0.9,
  details: { region: "knee", side: "right", reason: "Joelho encoberto" },
});

export const photoAnalysis: Analysis = {
  id: "an1",
  media_id: "m1",
  provider_version: "pose-1",
  biomechanics_version: "bio-1",
  rules_version: "regras-1",
  created_at: "2026-12-01T12:00:00",
  media: { view: "anterior", width: 640, height: 480, mime: "image/jpeg" },
  motion: {},
  quality: {
    landmark_visibility_mean: 0.8,
    coverage: 0.9,
    messages: ["Pouca luz."],
    limitations: ["Medida em 2D."],
  },
  measurements: [
    measurement("left_knee", "Joelho esquerdo", null),
    measurement("right_knee", "Joelho direito", 12.34),
  ],
  findings: [],
  frames: [{ frame_index: 0, timestamp_ms: 0, phase: "", landmarks: [] }],
};

const frame = (index: number, right: number | null, left: number) => ({
  frame_index: index * 6,
  timestamp_ms: index * 1000,
  phase: index ? "descending" : "initial",
  landmarks: [],
  measurements: {
    values: { right_knee: right, left_knee: left },
    velocity: { right_knee: index ? 5 : null },
  },
});

export const videoAnalysis: Analysis = {
  ...photoAnalysis,
  id: "an2",
  media_id: "m2",
  media: { ...photoAnalysis.media, mime: "video/webm" },
  motion: {
    version: "mov-1",
    signal: "right_knee",
    target_fps: 5,
    phase_detection: {
      cycles: [
        { complete: true, start_index: 0, peak_index: 1, end_index: 2 },
        { complete: false, start_index: 2, peak_index: 2, end_index: null },
      ],
      events: [{ type: "maximum", index: 1, timestamp_ms: 1000 }],
    },
  },
  measurements: [
    measurement("right_knee", "Joelho direito", 20),
    measurement("left_knee", "Joelho esquerdo", 18),
  ],
  frames: [frame(0, 10, 12), frame(1, 30, 24), frame(2, null, 15)],
};

export const movement: ROMDefinition = {
  movement: "knee_flexion",
  name: "Flexão do joelho",
  joint: "knee",
  plane: "sagittal",
  points: ["hip", "knee", "ankle"],
  formula: "",
  direction: 1,
  version: "rom-1",
  instructions: "Dobre o joelho.",
  limitations: [],
};

export const job: ProcessingJob = {
  id: "j1",
  media_id: "m2",
  state: "pending",
  progress: 0,
  error: "",
  updated_at: "2026-12-01T12:00:00",
  options: { fps: 5, camera_level_confirmed: true, view_confirmed: true },
};

export const step = (
  key: string,
  part: Partial<Omit<ProtocolStep, "definition">> & {
    definition?: Partial<ProtocolStep["definition"]>;
  } = {},
): ProtocolStep => ({
  id: "s-" + key,
  step_key: key,
  state: "not_started",
  revision: 1,
  result: "",
  note: "",
  started_at: null,
  completed_at: null,
  child_assessment_id: null,
  child: null,
  ...part,
  definition: {
    key,
    name: "Etapa " + key,
    kind: "manual",
    optional: false,
    available: true,
    instructions: "",
    ...part.definition,
  },
});

export const protocolRun = (steps: ProtocolStep[]): ProtocolRun => ({
  id: "r1",
  assessment_id: "a1",
  snapshot: {
    id: "d1",
    name: "Joelho",
    version: "1.0",
    steps: steps.map((s) => s.definition),
  },
  steps,
});
