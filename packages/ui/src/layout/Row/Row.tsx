import * as React from "react";

export interface RowProps {
  label: string;
  children: React.ReactNode;
  // A quiet line under the row.
  hint?: React.ReactNode;
  // The control the label names.
  htmlFor?: string;
}

// A label and its value or control on one line, in the card's shared label column.
export function Row({ label, children, hint, htmlFor }: RowProps): React.JSX.Element {
  return (
    <div className="ds-row">
      {htmlFor ? <label className="ds-row-label" htmlFor={htmlFor}>{label}</label> : <span className="ds-row-label">{label}</span>}
      <div className="ds-row-value">{children}</div>
      {hint && <p className="ds-row-hint">{hint}</p>}
    </div>
  );
}
