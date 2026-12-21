/** Junta classes ignorando valores vazios. */
export function classNames(
  ...names: (string | false | null | undefined)[]
): string | undefined {
  return names.filter(Boolean).join(" ") || undefined;
}
