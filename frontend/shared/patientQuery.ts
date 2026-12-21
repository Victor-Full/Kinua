export type PatientQuery = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Lê `?paciente=` do endereço (veja `routes`). */
export async function patientFrom(
  searchParams: PatientQuery["searchParams"],
): Promise<string | undefined> {
  const { paciente } = await searchParams;
  return typeof paciente === "string" && paciente ? paciente : undefined;
}
