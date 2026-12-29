import * as z from "zod/mini";
import { api, apiBlob, patch, post, upload } from "../http/client";
import { parseResponse } from "./contract";
import * as s from "./schemas";
import type {
  Activation,
  AnalyzeInput,
  AssessmentInput,
  AssessmentUpdate,
  CaptureStart,
  ClinicCreate,
  ClinicExtension,
  ClinicPatch,
  LoginInput,
  PatientCreate,
  PatientSearch,
  PasswordChange,
  PasswordReset,
  PatientUpdate,
  ReviewInput,
  ROMPreviewInput,
  ROMStart,
  StepUpdate,
  UserCreate,
  UserPatch,
  VideoJobInput,
} from "./types";

type Schema = z.ZodMiniType;

const read = async <S extends Schema>(schema: S, path: string) =>
  parseResponse(schema, await api(path), path);
const create = async <S extends Schema>(
  schema: S,
  path: string,
  body: unknown = {},
) => parseResponse(schema, await post(path, body), path);
const change = async <S extends Schema>(
  schema: S,
  path: string,
  body: unknown,
) => parseResponse(schema, await patch(path, body), path);

function sendFile(path: string, file: Blob, name: string, view: string) {
  const form = new FormData();
  form.append("file", file, name);
  form.append("view", view);
  return upload(path, form).then((data) =>
    parseResponse(s.idSchema, data, path),
  );
}

export type MemberScope = "clinic" | "platform";
export type MemberFilter = { q: string; clinic_id: string; status: string };
const membersPath = (scope: MemberScope) =>
  scope === "platform" ? "/platform/users" : "/admin/users";

/** Endereço de uma foto ou vídeo salvo, para `<img>` e `<video>`. */
export const mediaUrl = (id: string) => `/api/media/${id}`;

/** Todas as operações do backend usadas pelo app, em um lugar só. */
export const kinua = {
  login: (body: LoginInput) => create(s.ignoredSchema, "/auth/login", body),
  logout: () => create(s.ignoredSchema, "/auth/logout"),
  me: () => read(s.userSchema, "/auth/me"),
  chooseClinic: (clinic_id: string) =>
    create(s.ignoredSchema, "/auth/clinic", { clinic_id }),
  answerInvite: (clinic_id: string, accept: boolean) =>
    create(s.ignoredSchema, "/auth/invite", { clinic_id, accept }),
  // POST: o código do link não pode ir para a URL nem para os logs.
  checkInvite: (token: string) =>
    create(s.inviteSchema, "/auth/activate/check", { token }),
  activate: (body: Activation) =>
    create(s.ignoredSchema, "/auth/activate", body),
  forgotPassword: (email: string) =>
    create(s.ignoredSchema, "/auth/password/forgot", { email }),
  checkReset: (token: string) =>
    create(s.resetSchema, "/auth/password/reset/check", { token }),
  resetPassword: (body: PasswordReset) =>
    create(s.ignoredSchema, "/auth/password/reset", body),
  changePassword: (body: PasswordChange) =>
    create(s.ignoredSchema, "/auth/password", body),
  // Avisa que a pessoa está usando: as leituras automáticas não contam.
  keepSession: () => create(s.ignoredSchema, "/auth/session/keep"),
  devices: () => read(z.array(s.deviceSchema), "/auth/sessions"),
  closeDevice: (id: string) =>
    create(s.ignoredSchema, `/auth/sessions/${id}/close`),
  closeOtherDevices: () =>
    create(s.ignoredSchema, "/auth/sessions/close-others"),
  twoFactor: () => read(s.twoFactorSchema, "/auth/two-factor"),
  verifyCode: (code: string) =>
    create(s.ignoredSchema, "/auth/two-factor", { code }),
  setupTwoFactor: (code: string) =>
    create(s.twoFactorSetupSchema, "/auth/two-factor/setup", { code }),
  enableTwoFactor: (code: string) =>
    create(s.recoveryCodesSchema, "/auth/two-factor/enable", { code }),
  newRecoveryCodes: (code: string) =>
    create(s.recoveryCodesSchema, "/auth/two-factor/codes", { code }),
  dashboard: () => read(s.dashboardSchema, "/dashboard"),

  patient: (id: string) => read(s.patientSchema, `/patients/${id}`),
  // POST: o nome buscado não pode ir para a URL nem para os logs.
  searchPatients: (body: PatientSearch) =>
    create(s.patientPageSchema, "/patients/search", body),
  createPatient: (body: PatientCreate) =>
    create(s.patientSchema, "/patients", body),
  updatePatient: (id: string, body: PatientUpdate) =>
    change(s.patientSchema, `/patients/${id}`, body),
  archivePatient: (id: string, archived: boolean) =>
    create(s.patientSchema, `/patients/${id}/archive`, { archived }),
  patientAssessments: (id: string) =>
    read(z.array(s.assessmentSummarySchema), `/patients/${id}/assessments`),
  patientROM: (id: string) =>
    read(z.array(s.romHistoryRecordSchema), `/patients/${id}/rom`),

  assessment: (id: string) => read(s.assessmentSchema, `/assessments/${id}`),
  createAssessment: (body: AssessmentInput) =>
    create(s.assessmentSummarySchema, "/assessments", body),
  updateAssessment: (id: string, body: AssessmentUpdate) =>
    change(s.assessmentSchema, `/assessments/${id}`, body),
  analysisSeries: (id: string) =>
    read(z.array(s.frameSchema), `/analyses/${id}/series`),
  reviewFinding: (id: string, body: ReviewInput) =>
    create(s.ignoredSchema, `/findings/${id}/review`, body),
  compare: (a: string, b: string) =>
    read(s.comparisonSchema, `/comparisons?${new URLSearchParams({ a, b })}`),

  uploadPhoto: (id: string, photo: Blob, view: string) =>
    sendFile(`/assessments/${id}/media`, photo, "capture.jpg", view),
  uploadVideo: (id: string, video: File, view: string) =>
    sendFile(`/assessments/${id}/videos`, video, video.name, view),
  media: (id: string) =>
    apiBlob(`/media/${id}`, "Falha ao carregar a captura salva."),
  analyze: (id: string, body: AnalyzeInput) =>
    create(s.assessmentSchema, `/assessments/${id}/analyze`, body),

  jobs: (id: string) => read(z.array(s.jobSchema), `/assessments/${id}/jobs`),
  createJob: (id: string, body: VideoJobInput) =>
    create(s.jobSchema, `/assessments/${id}/jobs`, body),
  cancelJob: (id: string) => create(s.ignoredSchema, `/jobs/${id}/cancel`),

  protocols: () => read(s.protocolCatalogSchema, "/protocols"),
  pendingProtocols: () =>
    read(z.array(s.pendingProtocolSchema), "/protocols/pending"),
  startProtocol: (patient_id: string, version_id: string) =>
    create(s.startedSchema, "/assessment-protocols", {
      patient_id,
      version_id,
    }),
  saveStep: (id: string, step: string, body: StepUpdate) =>
    change(
      s.protocolRunSchema,
      `/assessment-protocols/${id}/steps/${step}`,
      body,
    ),
  captureStep: (id: string, step: string, body: CaptureStart) =>
    create(
      s.startedSchema,
      `/assessment-protocols/${id}/steps/${step}/capture`,
      body,
    ),
  completeProtocol: (id: string, conclusion: string) =>
    create(s.ignoredSchema, `/assessment-protocols/${id}/complete`, {
      conclusion,
    }),

  romMovements: () => read(z.array(s.romDefinitionSchema), "/rom/movements"),
  startROM: (body: ROMStart) =>
    create(s.startedSchema, "/rom/assessments", body),
  previewROM: (body: ROMPreviewInput) =>
    create(s.romPreviewSchema, "/rom/preview", body),

  members: (scope: MemberScope, filter: MemberFilter) =>
    read(
      z.array(s.memberSchema),
      `${membersPath(scope)}?${new URLSearchParams(filter)}`,
    ),
  createMember: (scope: MemberScope, body: UserCreate) =>
    create(s.memberSchema, membersPath(scope), body),
  updateMember: (scope: MemberScope, id: string, body: UserPatch) =>
    change(s.memberSchema, `${membersPath(scope)}/${id}`, body),
  resendInvite: (scope: MemberScope, id: string) =>
    create(s.ignoredSchema, `${membersPath(scope)}/${id}/invite`),
  cancelInvite: (scope: MemberScope, id: string) =>
    create(s.ignoredSchema, `${membersPath(scope)}/${id}/invite/cancel`),
  releaseTwoFactor: (id: string) =>
    create(s.ignoredSchema, `/platform/users/${id}/two-factor/release`),
  clinicAudit: () => read(z.array(s.auditSchema), "/admin/audit"),

  clinics: () => read(z.array(s.clinicSchema), "/platform/clinics"),
  createClinic: (body: ClinicCreate) =>
    create(s.clinicSchema, "/platform/clinics", body),
  updateClinic: (id: string, body: ClinicPatch) =>
    change(s.clinicSchema, `/platform/clinics/${id}`, body),
  extendClinic: (id: string, body: ClinicExtension) =>
    create(s.clinicSchema, `/platform/clinics/${id}/extend`, body),
  platformStats: () => read(s.platformStatsSchema, "/platform/dashboard"),
  platformAudit: () => read(z.array(s.auditSchema), "/platform/audit"),
};
