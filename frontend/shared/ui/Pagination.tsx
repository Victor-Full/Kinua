import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatInteger } from "@/engines/domain/formatters";
import { Button } from "./Button";

/** Troca de página. Some quando tudo cabe em uma. */
export function Pagination({
  offset,
  size,
  total,
  onMove,
}: {
  offset: number;
  size: number;
  total: number;
  onMove: (offset: number) => void;
}) {
  if (total <= size) return null;
  const last = Math.min(offset + size, total);
  return (
    <nav className="pagination" aria-label="Páginas">
      <span role="status">
        {formatInteger(Math.min(offset + 1, total))}–{formatInteger(last)} de{" "}
        {formatInteger(total)}
      </span>
      <Button
        variant="ghost"
        disabled={offset === 0}
        onClick={() => onMove(Math.max(0, offset - size))}
      >
        <ChevronLeft size={16} />
        Anteriores
      </Button>
      <Button
        variant="ghost"
        disabled={last >= total}
        onClick={() => onMove(offset + size)}
      >
        Próximos
        <ChevronRight size={16} />
      </Button>
    </nav>
  );
}
