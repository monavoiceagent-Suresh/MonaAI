import { useEffect, useRef, type ComponentPropsWithoutRef } from "react";

/**
 * A normal table on wide screens; on phones each row becomes a stacked card
 * (see `.table-cards` in styles.css). The header text is copied onto every cell
 * so it can be shown beside the value once the header row is hidden.
 */
export function CardTable({ className = "", ...props }: ComponentPropsWithoutRef<"table">) {
  const ref = useRef<HTMLTableElement>(null);
  // No dependency list: rows change with filters and paging, so relabel after every render.
  useEffect(() => {
    const table = ref.current;
    if (!table) return;
    const labels = Array.from(table.tHead?.rows[0]?.cells ?? [], (th) => th.textContent ?? "");
    for (const body of Array.from(table.tBodies)) {
      for (const row of Array.from(body.rows)) {
        let column = 0;
        for (const cell of Array.from(row.cells)) {
          cell.dataset.label = cell.colSpan > 1 ? "" : (labels[column] ?? "");
          column += cell.colSpan;
        }
      }
    }
  });
  return <table ref={ref} className={`table-cards ${className}`} {...props} />;
}
