// The token kinds the JSON and YAML highlighters emit, and the scanning helpers both share.

export type CodeTokenKind =
  | "key"
  | "string"
  | "number"
  | "boolean"
  | "null"
  | "comment"
  | "punctuation"
  | "plain";

export interface CodeToken {
  kind: CodeTokenKind;
  text: string;
}

export const NUMBER_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
export const YAML_BLOCK_HEADER_RE = /^([|>][+-]?\d*)(\s*)(#.*)?$/;

export function pushToken(tokens: CodeToken[], kind: CodeTokenKind, text: string): void {
  if (!text) return;
  const prev = tokens[tokens.length - 1];
  if (prev && prev.kind === kind) {
    prev.text += text;
  } else {
    tokens.push({ kind, text });
  }
}

export function readQuoted(line: string, start: number, quote: string): number {
  let i = start + 1;
  while (i < line.length) {
    const ch = line[i];
    if (quote === '"' && ch === "\\") {
      i += 2;
      continue;
    }
    if (quote === "'" && ch === "'" && line[i + 1] === "'") {
      i += 2;
      continue;
    }
    if (ch === quote) return i + 1;
    i += 1;
  }
  return line.length;
}

export function classifyScalar(raw: string): CodeTokenKind {
  if (raw === "true" || raw === "false") return "boolean";
  if (raw === "null" || raw === "~") return "null";
  if (NUMBER_RE.test(raw)) return "number";
  return "string";
}
