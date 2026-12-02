// Inline copy-to-clipboard button for code, prompt, and endpoint blocks.
import * as React from "react";
import { Icon } from "./Icon.tsx";

export interface CopyButtonProps {
  text: string;
  label?: string | undefined;
}

export function CopyButton({ text, label = "Copy" }: CopyButtonProps): React.JSX.Element {
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(id);
  }, [copied]);

  function copy(): void {
    void navigator.clipboard?.writeText(text).then(() => setCopied(true)).catch(() => undefined);
  }

  return (
    <button type="button" className="ui-copy-btn" onClick={copy} aria-label={copied ? "Copied" : label}>
      <Icon name={copied ? "check" : "copy"} />
      <span>{copied ? "Copied" : label}</span>
    </button>
  );
}
