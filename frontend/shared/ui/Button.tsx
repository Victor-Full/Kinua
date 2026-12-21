import type { ButtonHTMLAttributes } from "react";
import { classNames } from "./classNames";

const variants = {
  primary: "",
  secondary: "secondary",
  ghost: "ghost",
  text: "text-button",
  icon: "icon-button",
  selected: "selected",
};

type Variant = keyof typeof variants;
type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  fullWidth?: boolean;
} & (
    | { variant?: Exclude<Variant, "icon"> }
    // Botão só com ícone precisa de nome para leitores de tela.
    | { variant: "icon"; "aria-label": string }
  );

/**
 * Botão padrão. Dentro de formulário não envia nada por acidente: quem envia
 * declara `type="submit"`.
 */
export function Button({
  variant = "primary",
  fullWidth,
  className,
  type = "button",
  ...props
}: Props) {
  return (
    <button
      type={type}
      className={classNames(variants[variant], fullWidth && "full", className)}
      {...props}
    />
  );
}
