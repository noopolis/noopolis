import * as React from "react";

export interface InlineTextProps {
  label: string;
  value: string;
  onCommit: (next: string) => void;
  placeholder?: string;
  required?: boolean;
  id?: string;
}

// The class every control edited in place inside a row wears: text, numbers and selects.
export const inlineControl = "ds-inline";

// Text edited in place: it saves on Enter or when focus leaves, Escape puts the saved value back.
export function InlineText({ label, value, onCommit, placeholder, required, id }: InlineTextProps): React.JSX.Element {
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
      className={inlineControl}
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
