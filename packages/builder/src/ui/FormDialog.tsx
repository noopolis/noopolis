import * as React from "react";
import { CanvasIcon } from "./Icon.tsx";

export interface FormDialogProps {
  title: string;
  // The submit button's label.
  submit: string;
  // Reads the submitted fields. A thrown error shows under the fields and keeps the dialog open.
  onSubmit: (data: FormData) => unknown;
  // Shows a Remove button that calls this.
  onRemove?: (() => void) | null | undefined;
  className?: string;
  children?: React.ReactNode;
}

const closeDialog = (node: Element): void => node.closest("dialog")?.close();

// A form shown in a <dialog>: a titled header with a close button, the fields, an error line and the actions.
// The dialog closes after a successful submit unless the submit replaced the form with another one.
export function FormDialog({ title, submit, onSubmit, onRemove, className, children }: FormDialogProps): React.JSX.Element {
  const error = React.useRef<HTMLParagraphElement>(null);
  const cancel = (event: React.MouseEvent<HTMLButtonElement>): void => closeDialog(event.currentTarget);
  async function send(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector<HTMLButtonElement>('[type="submit"]');
    const shown = (): boolean => !!button?.isConnected && !!form.closest("dialog")?.open;
    try {
      if (button) button.disabled = true;
      await onSubmit(new FormData(form));
      if (shown()) closeDialog(form);
    } catch (problem) {
      if (shown() && error.current) error.current.textContent = problem instanceof Error ? problem.message : String(problem);
    } finally {
      if (button) button.disabled = false;
    }
  }
  return (
    <form className={className} onSubmit={(event) => void send(event)}>
      <header className="form-head">
        <h2 id="form-title">{title}</h2>
        <button type="button" className="icon-btn cancel" aria-label="Close" onClick={cancel}>
          <CanvasIcon name="x" />
        </button>
      </header>
      <div className="form-body">
        {children}
        <p className="form-error" role="alert" ref={error} />
      </div>
      <footer className="form-foot">
        {onRemove && (
          <button type="button" className="danger" onClick={() => onRemove()}>
            <CanvasIcon name="trash" />
            Remove
          </button>
        )}
        <button type="button" className="button quiet cancel" onClick={cancel}>Cancel</button>
        <button type="submit" className="button ink">{submit}</button>
      </footer>
    </form>
  );
}
