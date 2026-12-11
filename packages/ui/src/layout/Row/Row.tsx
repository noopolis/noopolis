import * as React from "react";

export interface RowProps {
  label: string;
  children: React.ReactNode;
  // A quiet line under the row.
  hint?: React.ReactNode;
  // The control the label names.
  htmlFor?: string;
  // The label above a wide control, such as a picker with a long choice, rather than beside it.
  stack?: boolean;
}

// A label and its value or control on one line, in the card's shared label column.
export function Row({ label, children, hint, htmlFor, stack }: RowProps): React.JSX.Element {
  return (
    <div className={stack ? "ds-row is-stacked" : "ds-row"}>
      {htmlFor ? <label className="ds-row-label" htmlFor={htmlFor}>{label}</label> : <span className="ds-row-label">{label}</span>}
      <div className="ds-row-value">{children}</div>
      {hint && <p className="ds-row-hint">{hint}</p>}
    </div>
  );
}
