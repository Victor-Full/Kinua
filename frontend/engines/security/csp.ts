type PolicyOptions = { nonce: string; development?: boolean };

/**
 * Política de conteúdo das páginas: só roda script que saiu deste servidor
 * nesta resposta. É o que impede código injetado de ler dados de pacientes.
 */
export function pagePolicy({
  nonce,
  development = false,
}: PolicyOptions): string {
  // O servidor de desenvolvimento avalia código e injeta estilos sem nonce.
  const scripts = `'self' 'nonce-${nonce}' 'strict-dynamic'`;
  const styles = `'self' 'nonce-${nonce}'`;
  return [
    "default-src 'none'",
    `script-src ${development ? scripts + " 'unsafe-eval'" : scripts}`,
    `style-src ${development ? "'self' 'unsafe-inline'" : styles}`,
    // Atributos style="" (tamanho do logotipo e barras) não executam código.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "media-src 'self' blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * Strict-Transport-Security, ou null quando desligado. Fica desligado até o
 * certificado da clínica ser confiável em todos os aparelhos: com ele ligado,
 * o navegador não deixa contornar um certificado inválido.
 */
export function transportSecurity(maxAge: string | undefined): string | null {
  const seconds = Number(maxAge);
  return Number.isInteger(seconds) && seconds > 0 ? `max-age=${seconds}` : null;
}
