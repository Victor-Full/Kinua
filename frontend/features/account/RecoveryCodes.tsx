"use client";
import { saveBlob } from "@/engines/media/download";
import { Button } from "@/shared/ui/Button";
import { Warning } from "@/shared/ui/feedback";

/** Aparece uma vez só: o servidor não consegue mostrar os códigos de novo. */
export default function RecoveryCodes({
  codes,
  onDone,
}: {
  codes: string[];
  onDone: () => void;
}) {
  const save = () =>
    saveBlob(
      new Blob([
        "Códigos de reserva do KINUA. Cada um vale uma vez.\n\n",
        codes.join("\n") + "\n",
      ]),
      "kinua-codigos-de-reserva.txt",
    );
  return (
    <div>
      <h2>Guarde os códigos de reserva</h2>
      <p>
        Se você perder o celular, cada código abre a sua conta uma vez. Guarde
        fora do celular, em papel ou no gerenciador de senhas.
      </p>
      <ul className="recovery-codes" aria-label="Códigos de reserva">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <Warning>Eles não aparecem de novo depois desta tela.</Warning>
      <div className="button-row">
        <Button variant="secondary" onClick={save}>
          Baixar códigos
        </Button>
        <Button onClick={onDone}>Já guardei</Button>
      </div>
    </div>
  );
}
