import * as React from "react";

export interface InlineTextProps {
  label: string;
  value: string;
  onCommit: (next: string) => void;
  placeholder?: string;
  required?: boolean;
  id?: string;
  // A sentence: the field wraps and grows to show all of it instead of cutting it off. Enter still saves.
  multiline?: boolean;
}

// The class every control edited in place inside a row wears: text, numbers and selects.
export const inlineControl = "ds-inline";

// Text edited in place: it saves on Enter or when focus leaves, Escape puts the saved value back.
export function InlineText({ label, value, onCommit, placeholder, required, id, multiline }: InlineTextProps): React.JSX.Element {
  const [draft, setDraft] = React.useState(value);
  React.useEffect(() => setDraft(value), [value]);
  const commit = (): void => {
    const next = draft.trim();
    if (next === value || (required && !next)) { setDraft(value); return; }
    onCommit(next);
  };
  const props = {
    id, className: inlineControl + (multiline ? " is-multiline" : ""), "aria-label": label, value: draft, placeholder, maxLength: 240,
    onBlur: commit,
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
      if (event.key === "Escape") { setDraft(value); event.currentTarget.blur(); }
    },
  };
  return multiline
    ? <textarea {...props} rows={1} onChange={(event) => setDraft(event.target.value.replace(/\n/g, " "))} />
    : <input {...props} onChange={(event) => setDraft(event.target.value)} />;
}
