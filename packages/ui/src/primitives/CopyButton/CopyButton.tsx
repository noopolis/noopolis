// Inline copy-to-clipboard button for code, prompt, and endpoint blocks.
import * as React from "react";
import { Icon } from "../../icons/Icon.tsx";

export interface CopyButtonProps {
  text: string | (() => string);
  label?: string | undefined;
  className?: string | undefined;
  title?: string | undefined;
  disabled?: boolean | undefined;
}

function fallbackCopy(value: string): boolean {
  if (typeof document === "undefined") return false;
  const area = document.createElement("textarea");
  area.value = value;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  area.style.pointerEvents = "none";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

export function CopyButton({ text, label = "Copy", className, title, disabled }: CopyButtonProps): React.JSX.Element {
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(id);
  }, [copied]);

  function copy(): void {
    const value = typeof text === "function" ? text() : text;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(value).then(
        () => setCopied(true),
        () => { if (fallbackCopy(value)) setCopied(true); },
      );
      return;
    }
    if (fallbackCopy(value)) setCopied(true);
  }

  return (
    <button
      type="button"
      className={className ? `ui-copy-btn ${className}` : "ui-copy-btn"}
      onClick={copy}
      disabled={disabled}
      title={title}
      aria-label={copied ? "Copied" : label}
    >
      <Icon name={copied ? "check" : "copy"} />
      <span>{copied ? "Copied" : label}</span>
    </button>
  );
}
