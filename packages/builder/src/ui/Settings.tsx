// Settings layout: a section is a quiet titled group of rows; a row is a label and its help on the left, its
// control on the right (stacked on narrow screens), with optional detail below. A section marked `fill` takes the
// height left in a fixed-height dialog, so a table inside it scrolls on its own.
import * as React from "react";

export interface SettingsSectionProps {
  title: string;
  description?: React.ReactNode;
  /** Controls beside the title, such as a status or an add button. */
  actions?: React.ReactNode;
  /** Take the remaining height of the column, for a table that scrolls by itself. */
  fill?: boolean | undefined;
  className?: string | undefined;
  attributes?: Record<`data-${string}`, string | number | boolean | undefined>;
  children: React.ReactNode;
}

export function SettingsSection({ title, description, actions, fill, className = "", attributes, children }: SettingsSectionProps): React.JSX.Element {
  const id = React.useId();
  return (
    <section className={"ui-section " + className} aria-labelledby={id} data-fill={fill ? "" : undefined} {...attributes}>
      <header className="ui-section-head">
        <h3 id={id} className="ui-section-title">{title}</h3>
        {actions && <div className="ui-section-actions">{actions}</div>}
        {description && <p className="ui-section-desc">{description}</p>}
      </header>
      <div className="ui-section-body">{children}</div>
    </section>
  );
}

export interface SettingsRowProps {
  label: React.ReactNode;
  description?: React.ReactNode;
  /** The id of the control the label names. */
  htmlFor?: string | undefined;
  /** The control, aligned to the end of the row. */
  control?: React.ReactNode;
  /** Detail under the row: progress, an error, an opened editor. */
  children?: React.ReactNode;
  className?: string | undefined;
  attributes?: Record<`data-${string}`, string | number | boolean | undefined>;
}

export function SettingsRow({ label, description, htmlFor, control, children, className = "", attributes }: SettingsRowProps): React.JSX.Element {
  return (
    <div className={"ui-row " + className} {...attributes}>
      <div className="ui-row-copy">
        {htmlFor ? <label className="ui-row-label" htmlFor={htmlFor}>{label}</label> : <span className="ui-row-label">{label}</span>}
        {description && <span className="ui-row-desc">{description}</span>}
      </div>
      {control && <div className="ui-row-control">{control}</div>}
      {children && <div className="ui-row-detail">{children}</div>}
    </div>
  );
}
