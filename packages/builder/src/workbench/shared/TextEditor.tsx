// The focused editor for long text a sidebar field holds (identity docs, prompts, speaking lines, memories): a roomy
// area, Save and Cancel, and a warning before unsaved changes are dropped. The field stays the value's one home.
import * as React from "react";
import { CanvasIcon } from "../../ui/components.ts";
import { openDialog } from "./dialog.tsx";

export interface TextEditorOptions {
  title: string;
  subtitle?: string | undefined;
  // The text the editor opens with.
  value: string;
  // Monospace for documents and code, proportional for prose.
  mono?: boolean | undefined;
  placeholder?: string | undefined;
  // A short note under the area: what the text compiles to.
  hint?: string | undefined;
  // Saves the text; a thrown error shows above the actions and keeps the editor open.
  onSave: (text: string) => unknown;
  // A second way out, such as going back to the generated document.
  reset?: { label: string; onReset: () => unknown } | undefined;
}

const count = (text: string): string => {
  const lines = text ? text.split("\n").length : 0;
  return lines + (lines === 1 ? " line" : " lines") + " · " + text.length + (text.length === 1 ? " character" : " characters");
};

function TextEditor({ title, subtitle, value, mono, placeholder, hint, onSave, reset }: TextEditorOptions): React.JSX.Element {
  const [text, setText] = React.useState(value);
  const [asking, setAsking] = React.useState(false);
  const [error, setError] = React.useState("");
  const form = React.useRef<HTMLFormElement>(null);
  const dirty = text !== value;
  const dirtyRef = React.useRef(dirty);
  dirtyRef.current = dirty;

  React.useEffect(() => {
    const dialog = form.current?.closest("dialog");
    if (!dialog) return;
    const guard = (event: Event): void => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      setAsking(true);
    };
    dialog.addEventListener("cancel", guard);
    return () => dialog.removeEventListener("cancel", guard);
  }, []);

  const close = (): void => form.current?.closest("dialog")?.close();
  const leave = (): void => (dirty ? setAsking(true) : close());
  async function run(action: () => unknown): Promise<void> {
    try {
      setError("");
      await action();
      close();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem));
    }
  }

  return (
    <form
      ref={form}
      className="text-editor-form"
      data-dirty={dirty || undefined}
      onSubmit={(event) => { event.preventDefault(); void run(() => onSave(text)); }}
    >
      <header className="form-head">
        <div className="form-head-titles">
          <h2 id="form-title" className="t-clip">{title}</h2>
          {subtitle && <p className="form-head-sub t-clip">{subtitle}</p>}
        </div>
        <button type="button" className="icon-btn" aria-label={"Close " + title} onClick={leave}>
          <CanvasIcon name="x" />
        </button>
      </header>
      <div className="text-editor-body">
        <textarea
          aria-label={title}
          className={"text-editor-area" + (mono ? " is-mono" : "")}
          value={text}
          placeholder={placeholder}
          spellCheck={!mono}
          onChange={(event) => { setText(event.target.value); setAsking(false); }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); form.current?.requestSubmit(); }
          }}
        />
        <div className="text-editor-meta">
          <span>{hint}</span>
          <span className="text-editor-count">{dirty ? "Edited · " : ""}{count(text)}</span>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
      <footer className="form-foot">
        {asking ? (
          <>
            <p className="text-editor-confirm" role="alert">Discard your unsaved changes?</p>
            <button type="button" className="button quiet" onClick={() => setAsking(false)}>Keep editing</button>
            <button type="button" className="button outline" onClick={close}>Discard</button>
          </>
        ) : (
          <>
            {reset && <button type="button" className="button quiet text-editor-reset" onClick={() => void run(reset.onReset)}>{reset.label}</button>}
            <button type="button" className="button quiet" onClick={leave}>Cancel</button>
            <button type="submit" className="button ink">Save</button>
          </>
        )}
      </footer>
    </form>
  );
}

// Opens the editor in the page dialog.
export function openTextEditor(options: TextEditorOptions): HTMLDialogElement {
  const dialog = openDialog(<TextEditor {...options} />);
  const area = dialog.querySelector<HTMLTextAreaElement>(".text-editor-area");
  area?.focus();
  area?.setSelectionRange(area.value.length, area.value.length);
  return dialog;
}
