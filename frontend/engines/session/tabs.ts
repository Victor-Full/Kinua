const CHANNEL = "kinua-session";

export type SessionTabs = {
  /** Avisa as outras abas que alguém entrou ou saiu. */
  announce: () => void;
  close: () => void;
};

/**
 * Liga as abas do mesmo navegador: elas dividem o cookie da sessão, então
 * entrar ou sair em uma muda todas. O aviso não leva dado nenhum; quem recebe
 * pergunta ao servidor quem está conectado.
 */
export function openSessionTabs(onChange: () => void): SessionTabs {
  // Navegador sem suporte: a verificação periódica da sessão continua valendo.
  if (typeof BroadcastChannel === "undefined")
    return { announce() {}, close() {} };
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = () => onChange();
  return {
    announce: () => channel.postMessage("changed"),
    close: () => channel.close(),
  };
}
