/**
 * Formato das respostas do backend, conferido em tempo de execução.
 *
 * O servidor declara as respostas em `backend/app/responses.py`; aqui fica só o
 * que a tela usa. `openapi.test.ts` acusa quando os dois lados discordam.
 */
import * as z from "zod/mini";

const text = z.string();
const number = z.number();
const flag = z.boolean();
const maybeText = z.nullable(text);
const maybeNumber = z.nullable(number);

/** Clínica que a pessoa pode abrir ou, com `invite`, convite à espera dela. */
export const clinicChoiceSchema = z.object({
  id: text,
  name: text,
  role: text,
  invite: flag,
});

export const userSchema = z.object({
  id: text,
  name: text,
  email: text,
  // Vazios enquanto a pessoa ainda não escolheu a clínica.
  role: maybeText,
  clinic_id: maybeText,
  clinic_name: maybeText,
  is_demo: z.optional(flag),
  clinics: z.array(clinicChoiceSchema),
  // Só nos últimos minutos da sessão.
  ending: z.nullable(z.object({ seconds_left: number, renewable: flag })),
});

export const patientSchema = z.object({
  id: text,
  name: text,
  birth_date: text,
  revision: z.optional(text),
  archived_at: z.optional(z.nullable(text)),
  details: z.record(text, z.nullable(z.union([text, number]))),
});

/** Uma página da lista; `total` conta todos os encontrados. */
export const patientPageSchema = z.object({
  items: z.array(patientSchema),
  total: number,
});

export const landmarkSchema = z.object({
  name: text,
  x: number,
  y: number,
  z: maybeNumber,
  visibility: number,
});

export const measurementSchema = z.object({
  // A prévia de ROM devolve medidas ainda sem id.
  id: z.optional(text),
  key: text,
  label: text,
  value: maybeNumber,
  unit: text,
  confidence: number,
  details: z.object({
    region: text,
    side: text,
    status: z.optional(text),
    reason: z.nullish(text),
    min: z.nullish(number),
    max: z.nullish(number),
    amplitude: z.nullish(number),
    valid_samples: z.nullish(number),
    total_samples: z.nullish(number),
  }),
});

export const findingSchema = z.object({
  id: text,
  description: text,
  state: text,
  region: text,
  confidence: number,
  explanation: z.object({
    reason: text,
    sample_index: z.nullish(number),
    timestamp_ms: z.nullish(number),
    related_factors: z.array(text),
    suggested_tests: z.array(text),
  }),
  reviews: z.array(z.object({ note: text, state: text, created_at: text })),
});

export const romDefinitionSchema = z.object({
  movement: text,
  name: text,
  joint: text,
  plane: text,
  points: z.array(text),
  formula: text,
  direction: number,
  version: text,
  instructions: text,
  limitations: z.array(text),
});

export const romRecordSchema = z.object({
  id: text,
  analysis_id: text,
  movement: text,
  side: text,
  minimum: number,
  maximum: number,
  excursion: number,
  peak_value: number,
  peak_frame_index: number,
  peak_timestamp_ms: number,
  confidence: number,
  details: z.object({
    valid_samples: number,
    total_samples: number,
    peak_index: number,
    movement_start_index: z.nullish(number),
  }),
});

/** Medida de ROM no histórico do paciente, com a origem de cada captura. */
export const romHistoryRecordSchema = z.extend(romRecordSchema, {
  assessment_id: text,
  created_at: text,
  view: text,
  provider_version: text,
  engine_version: text,
  fps: maybeNumber,
  review_state: text,
});

export const frameSchema = z.object({
  frame_index: number,
  timestamp_ms: number,
  phase: text,
  landmarks: z.array(landmarkSchema),
  // Em fotos o backend devolve um objeto vazio.
  measurements: z.optional(
    z.object({
      values: z.optional(z.record(text, maybeNumber)),
      velocity: z.optional(z.record(text, maybeNumber)),
    }),
  ),
});

const motionSchema = z.object({
  // Em fotos o backend devolve um objeto vazio.
  version: z.optional(text),
  rom: z.optional(romDefinitionSchema),
  signal: z.optional(text),
  target_fps: z.optional(number),
  phase_limitations: z.optional(text),
  phase_detection: z.optional(
    z.object({
      cycles: z.array(
        z.object({
          complete: flag,
          start_index: number,
          peak_index: number,
          end_index: maybeNumber,
        }),
      ),
      events: z.array(
        z.object({ type: text, index: number, timestamp_ms: number }),
      ),
    }),
  ),
});

export const analysisSchema = z.object({
  id: text,
  media_id: text,
  provider_version: text,
  biomechanics_version: text,
  rules_version: text,
  created_at: text,
  series_deferred: z.optional(flag),
  media: z.object({
    view: text,
    width: number,
    height: number,
    mime: text,
  }),
  motion: z.optional(motionSchema),
  quality: z.object({
    landmark_visibility_mean: number,
    coverage: number,
    messages: z.array(text),
    limitations: z.array(text),
  }),
  measurements: z.array(z.extend(measurementSchema, { id: text })),
  rom_measurements: z.optional(z.array(romRecordSchema)),
  findings: z.array(findingSchema),
  frames: z.array(frameSchema),
});

export const jobSchema = z.object({
  id: text,
  media_id: text,
  state: text,
  progress: number,
  error: text,
  updated_at: text,
  options: z.object({
    fps: z.literal([2, 5, 10]),
    camera_level_confirmed: z.literal(true),
    view_confirmed: z.literal(true),
  }),
});

const stepDefinitionSchema = z.object({
  key: text,
  name: text,
  kind: text,
  optional: flag,
  available: flag,
  instructions: text,
  movements: z.optional(z.array(text)),
});

const protocolDefinitionSchema = z.object({
  id: text,
  name: text,
  version: text,
  steps: z.array(stepDefinitionSchema),
});

export const stepStateSchema = z.enum([
  "not_started",
  "in_progress",
  "completed",
  "skipped",
]);

export const protocolStepSchema = z.object({
  id: text,
  step_key: text,
  state: stepStateSchema,
  revision: number,
  result: text,
  note: text,
  started_at: maybeText,
  completed_at: maybeText,
  child_assessment_id: maybeText,
  child: z.nullable(z.object({ id: text, status: text })),
  definition: stepDefinitionSchema,
});

export const protocolRunSchema = z.object({
  id: text,
  assessment_id: text,
  snapshot: protocolDefinitionSchema,
  steps: z.array(protocolStepSchema),
});

export const protocolCatalogSchema = z.object({
  categories: z.array(z.object({ id: text, name: text })),
  versions: z.array(
    z.object({
      id: text,
      version: text,
      definition: protocolDefinitionSchema,
      protocol: z.object({ name: text, category_id: text }),
    }),
  ),
});

/** Avaliação nas listagens: só os dados de cabeçalho. */
export const assessmentSummarySchema = z.object({
  id: text,
  patient_id: text,
  kind: text,
  mode: text,
  protocol: text,
  side: text,
  status: text,
  notes: text,
  conclusion: text,
  created_at: text,
});

/** Avaliação aberta, com análises, processamentos e protocolo. */
export const assessmentSchema = z.extend(assessmentSummarySchema, {
  assessment_protocol: z.nullable(protocolRunSchema),
  protocol_parent_id: maybeText,
  rom_session: z.nullable(
    z.object({
      movement: text,
      version: text,
      definition: romDefinitionSchema,
    }),
  ),
  jobs: z.array(jobSchema),
  analyses: z.array(analysisSchema),
});

export const pendingProtocolSchema = z.object({
  assessment: z.object({ id: text, patient_id: text }),
  patient_name: text,
  name: text,
  version: text,
  completed_steps: number,
  total_steps: number,
});

export const dashboardSchema = z.object({
  patients: number,
  assessments: number,
  pending: number,
  last_30_days: number,
  recent: z.array(z.extend(assessmentSummarySchema, { patient_name: text })),
});

export const comparisonSchema = z.object({
  comparable: flag,
  reasons: z.array(text),
  notice: z.optional(text),
  measurements: z.array(
    z.object({
      key: text,
      label: text,
      unit: text,
      a: maybeNumber,
      b: maybeNumber,
      difference: maybeNumber,
      reason: maybeText,
      statistic: text,
    }),
  ),
});

export const romPreviewSchema = z.object({
  measurements: z.array(measurementSchema),
  quality: z.object({ messages: z.array(text) }),
});

const accessSchema = z.object({
  allowed: flag,
  code: maybeText,
  expires_at: maybeText,
  days_remaining: maybeNumber,
});

export const clinicSchema = z.object({
  id: text,
  name: text,
  is_demo: flag,
  is_active: flag,
  plan_code: text,
  subscription_status: text,
  access_starts_at: maybeText,
  access_expires_at: maybeText,
  max_users: maybeNumber,
  access: accessSchema,
});

/** De quem é o convite aberto pelo link do e-mail. */
export const inviteSchema = z.object({
  clinic: text,
  email: text,
  name: text,
});

/** De quem é o link de senha nova. */
export const resetSchema = z.object({ email: text });

/** Verificação em duas etapas da própria conta. */
export const twoFactorSchema = z.object({
  enabled: flag,
  recovery_codes_left: z.number(),
});
export const twoFactorSetupSchema = z.object({
  secret: text,
  uri: text,
  qr: z.object({ size: z.number(), path: text }),
});
/** Aparelho com a conta aberta. */
export const deviceSchema = z.object({
  id: text,
  device: text,
  created_at: text,
  last_seen_at: text,
  current: flag,
});
export const recoveryCodesSchema = z.object({ recovery_codes: z.array(text) });

export const memberSchema = z.object({
  id: text,
  name: text,
  email: text,
  role: text,
  clinic_id: text,
  is_active: flag,
  access_starts_at: maybeText,
  access_expires_at: maybeText,
  last_login_at: maybeText,
  two_factor: flag,
  access: accessSchema,
});

export const auditSchema = z.object({
  id: text,
  action: text,
  actor_id: text,
  resource_id: text,
  created_at: text,
  changes: z.optional(z.unknown()),
});

export const platformStatsSchema = z.record(text, number);
export const idSchema = z.object({ id: text });
export const startedSchema = z.object({ assessment_id: text });
/** Respostas cujo conteúdo a tela não usa. */
export const ignoredSchema = z.unknown();
