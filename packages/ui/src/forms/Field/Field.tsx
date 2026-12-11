import * as React from "react";
import { NumberInput } from "../NumberInput/index.ts";

type Control = React.InputHTMLAttributes<HTMLInputElement> & React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export interface FieldProps extends Omit<Control, "value" | "defaultValue" | "title" | "maxLength"> {
  title: string;
  name: string;
  value?: string | number | null | undefined;
  // A multi-line text area with this many rows.
  area?: boolean;
  hidden?: boolean;
  // An input's length limit, 240 by default; null sets none.
  maxLength?: number | null;
}

// A labelled text input or text area. Forms read it with FormData, so it keeps its own value.
export function Field({ title, name, value, area, rows = 2, maxLength, hidden, ...control }: FieldProps): React.JSX.Element {
  const shared = { "aria-label": title, name, defaultValue: value ?? "" };
  return (
    <label className="field" hidden={hidden}>
      <span>{title}</span>
      {area ? <textarea {...shared} rows={rows} {...control} />
        : control.type === "number" ? <NumberInput {...shared} {...control} />
          : <input {...shared} maxLength={maxLength === null ? undefined : maxLength ?? 240} {...control} />}
    </label>
  );
}

export type Choices = readonly (readonly [value: string, label: string])[];

export interface SelectFieldProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "value" | "defaultValue" | "title"> {
  title: string;
  name: string;
  choices: Choices;
  value?: string | null | undefined;
  hidden?: boolean;
}

// A labelled drop-down of [value, label] choices.
export function SelectField({ title, name, choices, value, hidden, ...control }: SelectFieldProps): React.JSX.Element {
  return (
    <label className="field" hidden={hidden}>
      <span>{title}</span>
      <select aria-label={title} name={name} defaultValue={value ?? ""} {...control}>
        {choices.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
  );
}

export interface ChoiceProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "children"> {
  children: React.ReactNode;
}

// A labelled checkbox.
export function Choice({ children, className = "choice", ...input }: ChoiceProps): React.JSX.Element {
  return (
    <label className={className}>
      <input type="checkbox" {...input} />
      {children}
    </label>
  );
}
