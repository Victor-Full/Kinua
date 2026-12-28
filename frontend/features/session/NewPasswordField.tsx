import { useId, useState } from "react";
import { CheckboxField, TextField } from "@/shared/ui/Field";

/** Senha nova: dá para ver o que foi digitado, em vez de digitar duas vezes. */
export default function NewPasswordField() {
  const [visible, setVisible] = useState(false);
  const hint = useId();
  return (
    <>
      <TextField
        label="Nova senha"
        name="password"
        type={visible ? "text" : "password"}
        autoComplete="new-password"
        minLength={12}
        maxLength={128}
        aria-describedby={hint}
        required
      />
      <p id={hint} className="muted">
        Pelo menos 12 caracteres. Uma frase que só você conhece funciona bem.
      </p>
      <CheckboxField
        checked={visible}
        onChange={(e) => setVisible(e.target.checked)}
      >
        Mostrar senha
      </CheckboxField>
    </>
  );
}
