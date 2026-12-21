import type {
  ComponentPropsWithRef,
  InputHTMLAttributes,
  ReactNode,
} from "react";
import { Search } from "lucide-react";
import { classNames } from "./classNames";

type FieldProps = {
  label: string;
  /** Ocupa as duas colunas do formulário. */
  wide?: boolean;
};

const width = (wide?: boolean) => (wide ? "span2" : undefined);

// O rótulo envolve o campo: a ligação entre os dois não depende de ids.
export function TextField({
  label,
  wide,
  ...props
}: FieldProps & ComponentPropsWithRef<"input">) {
  return (
    <label className={width(wide)}>
      {label}
      <input {...props} />
    </label>
  );
}

export function TextAreaField({
  label,
  wide,
  ...props
}: FieldProps & ComponentPropsWithRef<"textarea">) {
  return (
    <label className={width(wide)}>
      {label}
      <textarea {...props} />
    </label>
  );
}

export function SelectField({
  label,
  wide,
  className,
  ...props
}: FieldProps & ComponentPropsWithRef<"select">) {
  return (
    <label className={className ?? width(wide)}>
      {label}
      <select {...props} />
    </label>
  );
}

export function CheckboxField({
  children,
  ...props
}: { children: ReactNode } & Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type"
>) {
  return (
    <label className="checkbox">
      <input type="checkbox" {...props} />
      <span>{children}</span>
    </label>
  );
}

/** Botão que abre o seletor de arquivos. */
export function FileButton({
  accept,
  disabled,
  onSelect,
  children,
}: {
  accept: string;
  disabled?: boolean;
  onSelect: (file: File) => void;
  children: ReactNode;
}) {
  return (
    <label className="button secondary upload">
      {children}
      <input
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onSelect(file);
          // Permite escolher de novo o mesmo arquivo.
          event.target.value = "";
        }}
      />
    </label>
  );
}

/** Busca com lupa; o nome acessível vem de `label`. */
export function SearchField({
  label,
  className,
  iconSize = 18,
  ...props
}: { label: string; iconSize?: number } & ComponentPropsWithRef<"input">) {
  return (
    <label className={classNames("search", className)}>
      <Search size={iconSize} aria-hidden="true" />
      <input aria-label={label} {...props} />
    </label>
  );
}
