// A compact data table that scrolls inside its own box: a toolbar (search, filters) above, a sticky header, and
// rows the caller renders as <tr> with one <td> per column. Inside a `fill` section or any flex column it takes the
// height left, so the dialog around it stays still while the rows scroll.
import * as React from "react";

export interface TableColumn {
  label: string;
  /** A CSS width for the column, such as "7rem"; columns without one share the rest. */
  width?: string | undefined;
  align?: "start" | "end" | undefined;
  /** Shown to screen readers only, for an actions column. */
  hidden?: boolean | undefined;
  /** Dropped when the table is narrow (a phone); give the column's cells the class "is-optional" too. */
  optional?: boolean | undefined;
}

const cellClass = (column: TableColumn): string | undefined =>
  [column.align === "end" ? "is-end" : "", column.optional ? "is-optional" : ""].filter(Boolean).join(" ") || undefined;

export interface DataTableProps {
  label: string;
  columns: readonly TableColumn[];
  toolbar?: React.ReactNode;
  /** Shown in place of the rows when there are none. */
  empty?: React.ReactNode;
  /** A line under the rows, such as "12 more; search to find them". */
  footer?: React.ReactNode;
  className?: string | undefined;
  attributes?: Record<`data-${string}`, string | number | boolean | undefined>;
  children: React.ReactNode;
}

export function DataTable({ label, columns, toolbar, empty, footer, className = "", attributes, children }: DataTableProps): React.JSX.Element {
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <div className={"ui-table " + className} {...attributes}>
      {toolbar && <div className="ui-table-tools">{toolbar}</div>}
      <div className="ui-table-scroll" data-table-scroll tabIndex={0} role="region" aria-label={label}>
        <table>
          <colgroup>{columns.map((column, n) => <col key={n} className={column.optional ? "is-optional" : undefined} style={column.width ? { width: column.width } : undefined} />)}</colgroup>
          <thead>
            <tr>
              {columns.map((column, n) => (
                <th key={n} scope="col" className={cellClass(column)}>
                  {column.hidden ? <span className="ui-sr-only">{column.label}</span> : column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length ? rows : empty && <tr className="ui-table-empty"><td colSpan={columns.length}>{empty}</td></tr>}
          </tbody>
        </table>
        {footer && <p className="ui-table-foot">{footer}</p>}
      </div>
    </div>
  );
}
