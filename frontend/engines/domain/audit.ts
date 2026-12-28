import { labelOf } from "./labels";

const actions: Readonly<Record<string, string>> = {
  "auth.login": "Entrou no sistema",
  "auth.logout": "Saiu do sistema",
  "bootstrap.created": "Primeiro administrador criado",
  "patient.created": "Paciente cadastrado",
  "patient.updated": "Paciente alterado",
  "patient.archived": "Paciente arquivado",
  "patient.restored": "Paciente reativado",
  "assessment.created": "Avaliação iniciada",
  "assessment.updated": "Avaliação alterada",
  "media.uploaded": "Foto enviada",
  "analysis.created": "Captura analisada",
  "finding.reviewed": "Medida revisada",
  "report.generated": "Relatório PDF gerado",
  "rom.started": "ROM iniciada",
  "video.uploaded": "Vídeo enviado",
  "video.enqueued": "Vídeo na fila",
  "video.processed": "Vídeo analisado",
  "video.cancelled": "Análise de vídeo cancelada",
  "video.failed": "Análise de vídeo falhou",
  "video.interrupted": "Análise de vídeo interrompida",
  "protocol.started": "Protocolo iniciado",
  "protocol.completed": "Protocolo concluído",
  "protocol.capture.created": "Captura do protocolo iniciada",
  "protocol.step.not_started": "Etapa reaberta",
  "protocol.step.in_progress": "Etapa em andamento",
  "protocol.step.completed": "Etapa concluída",
  "protocol.step.skipped": "Etapa ignorada com justificativa",
  "demo.created": "Demonstração criada",
  "demo.reset": "Demonstração reiniciada",
  clinic_created: "Clínica cadastrada",
  clinic_updated: "Clínica alterada",
  clinic_suspended: "Clínica suspensa",
  clinic_reactivated: "Clínica reativada",
  subscription_expired: "Assinatura expirada",
  subscription_extended: "Prazo da clínica estendido",
  "auth.password_created": "Senha criada",
  "auth.password_changed": "Senha trocada",
  "auth.password_reset": "Senha recuperada por e-mail",
  "auth.two_factor_enabled": "Verificação em duas etapas ligada",
  "auth.recovery_codes_created": "Códigos de reserva trocados",
  "auth.device_closed": "Outro aparelho desconectado",
  two_factor_released: "Celular perdido liberado",
  user_created: "Usuário cadastrado",
  user_invited: "Convite enviado",
  invite_resent: "Convite reenviado",
  invite_cancelled: "Convite retirado",
  invite_accepted: "Convite aceito",
  invite_refused: "Convite recusado",
  user_access_updated: "Acesso do usuário alterado",
  user_role_changed: "Permissão do usuário alterada",
  user_suspended: "Usuário suspenso",
  user_reactivated: "Usuário reativado",
};

/** Nome da ação na auditoria. A mesma ação de clínica e plataforma tem um nome só. */
export function auditLabel(action: string): string {
  return (
    actions[action] ??
    labelOf(actions, action.replace(/^(clinic|platform)\./, ""))
  );
}
