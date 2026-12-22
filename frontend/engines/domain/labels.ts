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
export const viewLabels: Labels = {
  anterior: "Anterior",
  posterior: "Posterior",
  lateral_right: "Lateral direita",
  lateral_left: "Lateral esquerda",
};
export const movementLabels: Labels = {
  static: "Postura parada",
  bilateral_squat: "Agachamento bilateral",
  single_leg_squat: "Agachamento unipodal",
  arm_raise: "Elevação de braço",
  rom: "Amplitude de movimento",
};

/** Valor sem rótulo conhecido aparece como veio do servidor. */
export const labelOf = (labels: Labels, value: string): string =>
  labels[value] ?? value;
