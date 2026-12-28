import type * as z from "zod/mini";
import type { components } from "./openapi.gen";
import type * as schemas from "./schemas";

// Corpos de requisição: gerados do OpenAPI do backend (npm run contract).
type Body = components["schemas"];
export type PatientInput = Body["PatientInput"];
export type PatientSearch = Body["PatientSearch"];
export type PatientUpdate = Body["PatientUpdate"];
export type AssessmentInput = Body["AssessmentInput"];
export type AssessmentUpdate = Body["AssessmentUpdate"];
export type AnalyzeInput = Body["AnalyzeInput"];
export type ReviewInput = Body["ReviewInput"];
export type VideoJobInput = Body["VideoJobInput"];
export type ROMPreviewInput = Body["ROMPreview"];
export type ROMStart = Body["ROMStart"];
export type CaptureStart = Body["CaptureStart"];
export type StepUpdate = Body["StepUpdate"];
export type ClinicCreate = Body["ClinicCreate"];
export type ClinicPatch = Body["ClinicPatch"];
export type ClinicExtension = Body["Extension"];
export type UserCreate = Body["UserCreate"];
export type UserPatch = Body["UserPatch"];
export type LoginInput = Body["Login"];
export type Activation = Body["Activation"];
export type PasswordReset = Body["PasswordReset"];
export type PasswordChange = Body["PasswordChange"];

// Respostas: derivadas dos esquemas conferidos em tempo de execução.
export type User = z.infer<typeof schemas.userSchema>;
export type Patient = z.infer<typeof schemas.patientSchema>;
export type PatientPage = z.infer<typeof schemas.patientPageSchema>;
export type Dashboard = z.infer<typeof schemas.dashboardSchema>;
export type AssessmentSummary = z.infer<typeof schemas.assessmentSummarySchema>;
export type Assessment = z.infer<typeof schemas.assessmentSchema>;
export type Analysis = z.infer<typeof schemas.analysisSchema>;
export type Frame = z.infer<typeof schemas.frameSchema>;
export type Measurement = z.infer<typeof schemas.measurementSchema>;
export type Finding = z.infer<typeof schemas.findingSchema>;
export type ProcessingJob = z.infer<typeof schemas.jobSchema>;
export type Comparison = z.infer<typeof schemas.comparisonSchema>;
export type ROMDefinition = z.infer<typeof schemas.romDefinitionSchema>;
export type ROMHistoryRecord = z.infer<typeof schemas.romHistoryRecordSchema>;
export type ProtocolRun = z.infer<typeof schemas.protocolRunSchema>;
export type ProtocolStep = z.infer<typeof schemas.protocolStepSchema>;
export type Clinic = z.infer<typeof schemas.clinicSchema>;
export type Access = Clinic["access"];
export type Member = z.infer<typeof schemas.memberSchema>;
export type TwoFactorSetup = z.infer<typeof schemas.twoFactorSetupSchema>;
