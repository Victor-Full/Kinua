import { TextField } from "./Field";

/** Código do aplicativo (6 números) ou, com `reserve`, um código de reserva. */
export default function CodeField({ reserve = false }: { reserve?: boolean }) {
  return reserve ? (
    <TextField
      label="Código de reserva"
      name="code"
      autoComplete="off"
      autoCapitalize="none"
      spellCheck={false}
      pattern="[A-Za-z2-7]{4}([ \-]?[A-Za-z2-7]{4}){2}"
      title="As 12 letras e números de um código que você guardou"
      maxLength={14}
      required
    />
  ) : (
    <TextField
      label="Código do aplicativo"
      name="code"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9 ]{6,7}"
      title="Os 6 números que aparecem no aplicativo"
      maxLength={7}
      required
    />
  );
}
