import type { ReactNode } from "react";

/**
 * Tabela com rolagem lateral em telas estreitas. `children` são as linhas.
 * Recebe foco para rolar também pelas setas do teclado.
 */
export function DataTable({
  label,
  columns,
  children,
}: {
  /** Nome da tabela para leitores de tela. */
  label: string;
  columns: string[];
  children: ReactNode;
}) {
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div className="table-wrap" role="region" aria-label={label} tabIndex={0}>
      <table>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
