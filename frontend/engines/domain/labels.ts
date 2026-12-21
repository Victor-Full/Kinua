type Labels = Readonly<Record<string, string>>;

export const assessmentStatusLabels: Labels = {
  draft: "Em preparação",
  review: "A revisar",
  completed: "Concluída",
};
export const assessmentKindLabels: Labels = {
  postural: "Postural",
  functional: "Funcional",
  movement: "Movimento",
  sports: "Esportiva",
  followup: "Acompanhamento",
};
export const planLabels: Labels = {
  trial: "Teste",
  monthly: "Mensal",
  quarterly: "Trimestral",
  annual: "Anual",
  custom: "Personalizado",
  lifetime: "Vitalício",
};
export const roleLabels: Labels = {
  platform_admin: "Administrador global",
  admin: "Administrador da clínica",
  physiotherapist: "Fisioterapeuta",
};
export const subscriptionStatusLabels: Labels = {
  active: "Ativo",
  trial: "Teste",
  suspended: "Suspenso",
  expired: "Expirado",
  cancelled: "Cancelado",
};
export const stepLabels: Labels = {
  not_started: "Não iniciada",
  in_progress: "Em andamento",
  completed: "Concluída",
  skipped: "Ignorada com justificativa",
};
export const sideLabels: Labels = {
  right: "Direito",
  left: "Esquerdo",
  bilateral: "Bilateral",
};
