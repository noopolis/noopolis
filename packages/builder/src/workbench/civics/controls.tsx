// Controlled fields for the civic editors: they edit a draft in React state and the dialog saves the draft.
import * as React from "react";
import { runDayName } from "@noopolis/model";
import { NumberInput } from "@noopolis/ui/react";

export interface TextProps { title: string; value: string; onChange(value: string): void; area?: boolean; placeholder?: string; maxLength?: number }

export function Text({ title, value, onChange, area, placeholder, maxLength = 240 }: TextProps): React.JSX.Element {
  const shared = { "aria-label": title, value, placeholder, maxLength };
  return <label className="field"><span>{title}</span>
    {area ? <textarea {...shared} rows={2} onChange={(e) => onChange(e.currentTarget.value)} />
      : <input {...shared} onChange={(e) => onChange(e.currentTarget.value)} />}
  </label>;
}

export interface NumberProps { title: string; value: number; min: number; max: number; onChange(value: number): void }

export function NumberField({ title, value, min, max, onChange }: NumberProps): React.JSX.Element {
  return <label className="field"><span>{title}</span>
    <NumberInput aria-label={title} value={value} min={min} max={max} step={1}
      onChange={(e) => onChange(Math.max(min, Math.min(max, Math.round(Number(e.currentTarget.value) || 0))))} />
  </label>;
}

export interface PickProps { title: string; value: string; choices: readonly (readonly [string, string])[]; onChange(value: string): void }

export function Pick({ title, value, choices, onChange }: PickProps): React.JSX.Element {
  return <label className="field"><span>{title}</span>
    <select aria-label={title} value={value} onChange={(e) => onChange(e.currentTarget.value)}>
      {choices.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select>
  </label>;
}

export interface ChecksProps { legend: string; values: readonly string[]; choices: readonly (readonly [string, string])[]; onChange(values: string[]): void }

// A group of checkboxes over a list of values, kept in the order of the choices.
export function Checks({ legend, values, choices, onChange }: ChecksProps): React.JSX.Element {
  const toggle = (id: string, on: boolean) => onChange(choices.map(([key]) => key).filter((key) => (key === id ? on : values.includes(key))));
  return <fieldset className="civic-checks"><legend>{legend}</legend>
    {choices.map(([id, label]) => <label key={id} className="choice">
      <input type="checkbox" checked={values.includes(id)} onChange={(e) => toggle(id, e.currentTarget.checked)} />{label}
    </label>)}
  </fieldset>;
}

/** A moment of the run as people say it: a day (0 is the first, a Monday) and a 24-hour clock time. */
export interface When { day: number; time: string }

// The first two weeks of the run, and the day already chosen when it comes later.
const dayChoices = (day: number): [string, string][] => [...new Set([...Array.from({ length: 14 }, (_, n) => n), day])]
  .map((n) => [String(n), runDayName(n)]);

export function WhenFields({ value, onChange }: { value: When; onChange(value: When): void }): React.JSX.Element {
  return <div className="civic-row">
    <Pick title="Day" value={String(value.day)} choices={dayChoices(value.day)} onChange={(day) => onChange({ ...value, day: Number(day) })} />
    <label className="field civic-clock"><span>Time</span>
      <input type="time" aria-label="Time" value={value.time} step={60} required onChange={(e) => e.currentTarget.value && onChange({ ...value, time: e.currentTarget.value })} />
    </label>
  </div>;
}

// A draft the dialog body edits and the save reads.
export interface Box<T> { current: T }
