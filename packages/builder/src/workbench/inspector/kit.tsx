// The inspector's shared parts, so every tab reads as one system: a frame with an optional pinned head, one scrolling
// body and a docked footer; titled sections; cards of aligned label and value rows; inline text; document rows.
import * as React from "react";
import type { IconName } from "../../ui/index.ts";
import { Icon } from "../../ui/components.ts";
import { Kicker } from "../shared/index.ts";

export function TabFrame({ head, foot, children, label }: {
  head?: React.ReactNode; foot?: React.ReactNode; children: React.ReactNode; label?: string;
}): React.JSX.Element {
  return (
    <div className="tab-frame" aria-label={label}>
      {head && <div className="tab-head">{head}</div>}
      <div className="inspect-scroll" data-scroll="">
        <div className="inspect-content">{children}</div>
      </div>
      {foot && <footer className="inspect-foot">{foot}</footer>}
    </div>
  );
}

export function Section({ title, action, children, className, label }: {
  title: string; action?: React.ReactNode; children: React.ReactNode; className?: string; label?: string;
}): React.JSX.Element {
  return (
    <section className={"insp-section" + (className ? " " + className : "")} aria-label={label ?? title}>
      <header className="insp-section-head"><Kicker>{title}</Kicker>{action}</header>
      {children}
    </section>
  );
}

export const Card = ({ children, className }: { children: React.ReactNode; className?: string }): React.JSX.Element =>
  <div className={"insp-card" + (className ? " " + className : "")}>{children}</div>;

// A label and its value or control on one line, in the card's shared label column.
export function Row({ label, children, hint, htmlFor }: {
  label: string; children: React.ReactNode; hint?: React.ReactNode; htmlFor?: string;
}): React.JSX.Element {
  return (
    <div className="insp-row">
      {htmlFor ? <label className="insp-row-label" htmlFor={htmlFor}>{label}</label> : <span className="insp-row-label">{label}</span>}
      <div className="insp-row-value">{children}</div>
      {hint && <p className="insp-row-hint">{hint}</p>}
    </div>
  );
}

// Text edited in place: it saves on Enter or when focus leaves, Escape puts the saved value back.
export function InlineText({ label, value, onCommit, placeholder, required, id }: {
  label: string; value: string; onCommit: (next: string) => void; placeholder?: string; required?: boolean; id?: string;
}): React.JSX.Element {
  const [draft, setDraft] = React.useState(value);
  React.useEffect(() => setDraft(value), [value]);
  const commit = (): void => {
    const next = draft.trim();
    if (next === value || (required && !next)) { setDraft(value); return; }
    onCommit(next);
  };
  return (
    <input
      id={id}
      className="insp-inline"
      aria-label={label}
      value={draft}
      placeholder={placeholder}
      maxLength={240}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") { setDraft(value); event.currentTarget.blur(); }
      }}
    />
  );
}

// A long value shown as a short preview with an Edit button that opens the focused editor.
// A long text as one row: a short preview with Edit, or, when there is none, a muted "No ..." label with Add.
export function DocRow({ title, meta, preview, missing, hint, onEdit }: {
  title: string; meta?: string; preview: string; missing: string; hint?: string; onEdit: () => void;
}): React.JSX.Element {
  const text = preview.trim();
  if (!text) return (
    <div className="insp-doc is-missing" title={hint}>
      <span>{missing}</span>
      <button type="button" className="insp-link" aria-label={"Add " + title} onClick={onEdit}><Icon name="plus" />Add</button>
    </div>
  );
  return (
    <div className="insp-doc">
      <div className="insp-doc-head">
        <b>{title}</b>
        {meta && <small>{meta}</small>}
        <button type="button" className="insp-link" aria-label={"Edit " + title} onClick={onEdit}><Icon name="edit" />Edit</button>
      </div>
      <p className="insp-doc-preview">{text}</p>
    </div>
  );
}

export function Empty({ icon, children }: { icon: IconName; children: React.ReactNode }): React.JSX.Element {
  return <p className="insp-empty"><Icon name={icon} /><span>{children}</span></p>;
}
