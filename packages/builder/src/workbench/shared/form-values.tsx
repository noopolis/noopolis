// Reading submitted dialog fields.
import * as React from "react";
import { Field } from "../../ui/components.ts";

export const textValue = (f: FormData, key: string): string => String(f.get(key) || "").trim();

export function requiredName(f: FormData): string {
  const name = textValue(f, "name");
  if (!name) throw new Error("Enter a name.");
  return name;
}

// A Markdown document field. An unchanged generated preview saves as the stored value, so it stays generated.
export function promptValue(f: FormData, key: string, old: string | undefined, generated = ""): string | undefined {
  const raw = String(f.get(key) ?? "");
  if (raw === (old ?? generated).replace(/\r\n?/g, "\n")) return old;
  return raw;
}

const promptLabels: Record<string, string> = {
  "AGENTS.md": "Role instructions (AGENTS.md)",
  "SOUL.md": "Personality and voice (SOUL.md)",
  "MEMORY.md": "Starting memory (MEMORY.md)",
  "TEAM.md": "Group charter (TEAM.md)",
};

export interface PromptFieldProps { file: string; name: string; value: string | undefined; generated?: string; placeholder?: string | undefined }

export function PromptField({ file, name, value, generated = "", placeholder }: PromptFieldProps): React.JSX.Element {
  return <Field title={promptLabels[file] || file} name={name} value={value ?? generated} area rows={7} {...(placeholder ? { placeholder } : {})} />;
}
