import { queryOptions, type QueryClient } from "@tanstack/react-query";
import {
  kinua,
  type MemberFilter,
  type MemberScope,
} from "@/engines/api/endpoints";
import type { Assessment, Patient, User } from "@/engines/api/types";
import { ApiError } from "@/engines/http/errors";

const HEARTBEAT = 15_000;
export const PATIENTS_PER_PAGE = 50;

/** Leituras do backend: chave de cache e função de busca sempre juntas. */
export const queries = {
  // null: ninguém conectado.
  me: () =>
    queryOptions<User | null>({
      queryKey: ["me"],
      queryFn: async ({ client }) => {
        const user = await kinua.me();
        // Outra pessoa ou outra clínica em outra aba: o cache anterior não serve.
        const previous = client.getQueryData(queries.me().queryKey);
        if (
          previous &&
          previous.id + previous.clinic_id !== user.id + user.clinic_id
        )
          forgetData(client);
        return user;
      },
      // Percebe sessão encerrada ou acesso suspenso sem o usuário clicar em nada.
      refetchInterval: (query) => (query.state.data ? HEARTBEAT : false),
      refetchIntervalInBackground: true,
      retry: false,
    }),
  devices: () =>
    queryOptions({ queryKey: ["devices"], queryFn: kinua.devices }),
  twoFactor: () =>
    queryOptions({ queryKey: ["two-factor"], queryFn: kinua.twoFactor }),
  dashboard: () =>
    queryOptions({ queryKey: ["dashboard"], queryFn: kinua.dashboard }),
  /** Raiz de tudo o que lista ou mostra paciente; serve para invalidar. */
  patients: () => ({ queryKey: ["patients"] }) as const,
  // Os mais recentes primeiro, uma página por vez.
  patientPage: (q = "", offset = 0, archived = false) =>
    queryOptions({
      queryKey: ["patients", "page", q, offset, archived],
      queryFn: () =>
        kinua.searchPatients({ q, offset, archived, limit: PATIENTS_PER_PAGE }),
    }),
  // null: não existe nesta clínica.
  patient: (id: string) =>
    queryOptions<Patient | null>({
      queryKey: ["patients", "one", id],
      queryFn: () =>
        kinua.patient(id).catch((error: unknown) => {
          if (error instanceof ApiError && error.status === 404) return null;
          throw error;
        }),
    }),
  history: (patientId: string) =>
    queryOptions({
      queryKey: ["history", patientId],
      queryFn: () => kinua.patientAssessments(patientId),
    }),
  patientROM: (patientId: string) =>
    queryOptions({
      queryKey: ["patient-rom", patientId],
      queryFn: () => kinua.patientROM(patientId),
    }),
  // Avaliação aberta: só muda quando a própria tela salva algo.
  assessment: (id: string) =>
    queryOptions({
      queryKey: ["assessment", id],
      queryFn: () => kinua.assessment(id),
      staleTime: Infinity,
    }),
  comparisonOptions: (ids: string[]) =>
    queryOptions({
      queryKey: ["comparison-options", ids],
      queryFn: () => Promise.all(ids.map((id) => kinua.assessment(id))),
    }),
  // A série de uma análise salva é imutável.
  analysisSeries: (id: string) =>
    queryOptions({
      queryKey: ["analysis-series", id],
      queryFn: () => kinua.analysisSeries(id),
      staleTime: Infinity,
    }),
  jobs: (assessmentId: string) =>
    queryOptions({
      queryKey: ["jobs", assessmentId],
      queryFn: () => kinua.jobs(assessmentId),
    }),
  protocols: () =>
    queryOptions({
      queryKey: ["protocols"],
      queryFn: kinua.protocols,
      staleTime: Infinity,
    }),
  pendingProtocols: () =>
    queryOptions({
      queryKey: ["pending-protocols"],
      queryFn: kinua.pendingProtocols,
    }),
  romMovements: () =>
    queryOptions({
      queryKey: ["rom-movements"],
      queryFn: kinua.romMovements,
      staleTime: Infinity,
    }),
  members: (scope: MemberScope, filter: MemberFilter) =>
    queryOptions({
      queryKey: ["members", scope, filter],
      queryFn: () => kinua.members(scope, filter),
    }),
  clinicAudit: () =>
    queryOptions({ queryKey: ["clinic-audit"], queryFn: kinua.clinicAudit }),
  clinics: () =>
    queryOptions({ queryKey: ["platform", "clinics"], queryFn: kinua.clinics }),
  platformStats: () =>
    queryOptions({
      queryKey: ["platform", "stats"],
      queryFn: kinua.platformStats,
    }),
  platformAudit: () =>
    queryOptions({
      queryKey: ["platform", "audit"],
      queryFn: kinua.platformAudit,
    }),
};

function forgetData(client: QueryClient): void {
  client.removeQueries({ predicate: (query) => query.queryKey[0] !== "me" });
}

/** Troca de usuário ou de clínica: apaga da memória tudo o que o anterior carregou. */
export function setSession(client: QueryClient, user: User | null): void {
  forgetData(client);
  client.setQueryData(queries.me().queryKey, user);
}

/** Guarda a versão que o servidor acabou de devolver, sem buscar de novo. */
export function storeAssessment(
  client: QueryClient,
  assessment: Assessment,
): void {
  client.setQueryData(queries.assessment(assessment.id).queryKey, assessment);
}
