const LOCALE = "pt-BR";
type DateInput = string | number | Date;

export const formatDate = (value: DateInput) =>
  new Date(value).toLocaleDateString(LOCALE);

export const formatDateTime = (value: DateInput) =>
  new Date(value).toLocaleString(LOCALE);

export const formatTime = (value: DateInput) =>
  new Date(value).toLocaleTimeString(LOCALE);

/** Ex.: 21 de dezembro de 2026 */
export const formatLongDate = (value: DateInput) =>
  new Date(value).toLocaleDateString(LOCALE, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

/** Ex.: 21/12 */
export const formatDayMonth = (value: DateInput) =>
  new Date(value).toLocaleDateString(LOCALE, {
    day: "2-digit",
    month: "2-digit",
  });

/**
 * Data sem hora (AAAA-MM-DD), como a de nascimento. O meio-dia local evita
 * que o fuso horário mostre o dia anterior.
 */
export const formatCalendarDate = (value: string) =>
  formatDate(value + "T12:00:00");

export const formatInteger = (value: number) => value.toLocaleString(LOCALE);

/** Vencimento de acesso; vazio quer dizer ilimitado. */
export const formatExpiry = (value: string | null) =>
  value ? formatDateTime(value) : "Sem expiração";

/** Ângulo com uma casa; sem valor medido, mostra o texto alternativo. */
export const formatDegrees = (
  value: number | null | undefined,
  fallback = "—",
) => (value == null ? fallback : value.toFixed(1) + "°");

/** Proporção de 0 a 1 como percentual inteiro. */
export const formatPercent = (ratio: number) => (ratio * 100).toFixed(0) + "%";
