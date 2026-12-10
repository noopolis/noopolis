// The parts the setup panels share: text that saves as it is typed, a count with minus and plus, the Cancel and Add
// buttons, and the keys (Escape cancels, Enter in a text field adds).
import * as React from "react";
import { Icon, inlineControl } from "@noopolis/ui/react";
import type { ViewState } from "../shared/index.ts";
import { cancelDraft, confirmDraft } from "./draft-actions.ts";

/** Escape anywhere cancels the open draft, unless something else (a dialog, a menu) took it first; so does leaving the page. */
export function useDraftKeys(ui: ViewState): void {
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      cancelDraft(ui);
    };
    // Leaving the page before adding it takes it out, as Cancel does, so it is not saved half set up.
    const onLeave = (): void => cancelDraft(ui);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pagehide", onLeave);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pagehide", onLeave);
    };
  }, [ui]);
}

export interface LiveTextProps {
  id: string;
  label: string;
  value: string;
  // Called a moment after typing stops, and when the field is left.
  onType: (value: string) => void;
  placeholder?: string | undefined;
  required?: boolean | undefined;
  onEnter?: (() => void) | undefined;
}

/** A text field whose value reaches the project as it is typed. */
export function LiveText({ id, label, value, onType, placeholder, required, onEnter }: LiveTextProps): React.JSX.Element {
  const [text, setText] = React.useState(value);
  const timer = React.useRef(0), sent = React.useRef(value);
  React.useEffect(() => { if (value !== sent.current) { sent.current = value; setText(value); } }, [value]);
  React.useEffect(() => () => window.clearTimeout(timer.current), []);
  const send = (next: string): void => {
    window.clearTimeout(timer.current);
    const trimmed = next.trim();
    if ((required && !trimmed) || trimmed === sent.current) return;
    sent.current = trimmed;
    onType(trimmed);
  };
  return <input id={id} className={inlineControl} aria-label={label} value={text} placeholder={placeholder} maxLength={240} autoComplete="off"
    onChange={(event) => {
      const next = event.currentTarget.value;
      setText(next);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => send(next), 350);
    }}
    onBlur={() => { if (required && !text.trim()) setText(sent.current); else send(text); }}
    onKeyDown={(event) => {
      if (event.key !== "Enter" || !onEnter) return;
      event.preventDefault();
      send(text);
      onEnter();
    }} />;
}

/** A small count with minus and plus buttons. */
export function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (next: number) => void }):
  React.JSX.Element {
  return <span className="draft-stepper" role="group" aria-label={label}>
    <button type="button" className="icon-btn" aria-label={"Fewer " + label.toLowerCase()} disabled={value <= min} onClick={() => onChange(value - 1)}>
      <Icon name="minus" /></button>
    <output aria-live="polite">{value}</output>
    <button type="button" className="icon-btn" aria-label={"More " + label.toLowerCase()} disabled={value >= max} onClick={() => onChange(value + 1)}>
      <Icon name="plus" /></button>
  </span>;
}

/** Cancel, and the one action that keeps the draft. */
export function DraftFoot({ ui, add }: { ui: ViewState; add: string }): React.JSX.Element {
  return <div className="draft-foot">
    <button type="button" className="button quiet" onClick={() => cancelDraft(ui)}>Cancel</button>
    <button type="button" className="button ink" onClick={() => confirmDraft(ui)}>{add}</button>
  </div>;
}
