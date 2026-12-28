import type { User } from "@/engines/api/types";

/** Endereços das telas. Nenhuma tela escreve uma URL à mão. */
const withPatient = (path: string, patientId?: string) =>
  patientId ? `${path}?paciente=${encodeURIComponent(patientId)}` : path;

export const routes = {
  home: "/",
  password: "/senha",
  patients: "/pacientes",
  newPatient: "/pacientes/novo",
  patient: (id: string) => `/pacientes/${encodeURIComponent(id)}`,
  editPatient: (id: string) => `/pacientes/${encodeURIComponent(id)}/editar`,
  assessments: "/avaliacoes",
  newAssessment: (patientId?: string) =>
    withPatient("/avaliacoes/nova", patientId),
  assessment: (id: string) => `/avaliacoes/${encodeURIComponent(id)}`,
  protocols: (patientId?: string) => withPatient("/protocolos", patientId),
  rom: (patientId?: string) => withPatient("/rom", patientId),
  reports: "/relatorios",
  settings: "/configuracoes",
  platform: "/plataforma",
  platformClinics: "/plataforma/clinicas",
  platformUsers: "/plataforma/usuarios",
  platformAudit: "/plataforma/auditoria",
  platformAccount: "/plataforma/conta",
};

/** Primeira tela de cada perfil. */
export const homeFor = (user: Pick<User, "role">) =>
  user.role === "platform_admin" ? routes.platform : routes.home;
