/**
 * Lê um campo de texto ou seleção. O tipo restrito vale para `<select>` de
 * opções fixas; o backend continua validando o valor recebido.
 */
export function formText<T extends string = string>(
  form: FormData,
  name: string,
): T {
  const value = form.get(name);
  return (typeof value === "string" ? value : "") as T;
}

/** Lê um número opcional: vazio vira null. */
export function formNumber(form: FormData, name: string): number | null {
  const value = formText(form, name).trim();
  return value ? Number(value) : null;
}
