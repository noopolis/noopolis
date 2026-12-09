// Pure JSON and YAML syntax tokenizer, live validator, formatter, and entry counter.
// Domain-free: used by CodeEditor and unit-tested directly.
import { isMap, parseDocument } from "yaml";
import { pushToken, readQuoted, type CodeToken } from "./code-tokens.ts";
import { tokenizeYamlLines } from "./code-yaml-tokens.ts";

export type CodeLanguage = "yaml" | "json";

export interface CodeValidation {
  valid: boolean;
  empty?: boolean;
  message: string;
  line?: number | undefined;
}

const JSON_NUMBER_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/;

function tokenizeJsonLine(line: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  let i = 0;
  while (i < line.length) {
    const ch = line[i] ?? "";
    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /\s/.test(line[j] ?? "")) j += 1;
      pushToken(tokens, "plain", line.slice(i, j));
      i = j;
      continue;
    }
    if (ch === "/" && line[i + 1] === "/") {
      pushToken(tokens, "comment", line.slice(i));
      break;
    }
    if (ch === '"') {
      const end = readQuoted(line, i, '"');
      let look = end;
      while (look < line.length && /\s/.test(line[look] ?? "")) look += 1;
      const isKey = line[look] === ":";
      pushToken(tokens, isKey ? "key" : "string", line.slice(i, end));
      i = end;
      continue;
    }
    if ("{}[]:,".includes(ch)) {
      pushToken(tokens, "punctuation", ch);
      i += 1;
      continue;
    }
    const rest = line.slice(i);
    if (rest.startsWith("true") && !/[A-Za-z0-9_$]/.test(rest[4] ?? "")) {
      pushToken(tokens, "boolean", "true");
      i += 4;
      continue;
    }
    if (rest.startsWith("false") && !/[A-Za-z0-9_$]/.test(rest[5] ?? "")) {
      pushToken(tokens, "boolean", "false");
      i += 5;
      continue;
    }
    if (rest.startsWith("null") && !/[A-Za-z0-9_$]/.test(rest[4] ?? "")) {
      pushToken(tokens, "null", "null");
      i += 4;
      continue;
    }
    const numMatch = rest.match(JSON_NUMBER_RE);
    if (numMatch && !/[A-Za-z0-9_$]/.test(rest[numMatch[0].length] ?? "")) {
      pushToken(tokens, "number", numMatch[0]);
      i += numMatch[0].length;
      continue;
    }
    pushToken(tokens, "plain", ch);
    i += 1;
  }
  return tokens;
}

export function tokenizeCode(code: string, language: CodeLanguage): CodeToken[][] {
  const lines = code.split("\n");
  if (language === "json") return lines.map(tokenizeJsonLine);
  return tokenizeYamlLines(lines);
}

function lineFromOffset(source: string, offset: number): number {
  const clamped = Math.max(0, Math.min(offset, source.length));
  let line = 1;
  for (let i = 0; i < clamped; i += 1) {
    if (source[i] === "\n") line += 1;
  }
  return line;
}

export function validateCode(
  code: string,
  language: CodeLanguage,
  options?: { requireMapping?: boolean },
): CodeValidation {
  const trimmed = code.trim();
  if (!trimmed) {
    return { valid: true, empty: true, message: language === "json" ? "Empty JSON" : "Empty YAML" };
  }

  if (language === "json") {
    try {
      const parsed: unknown = JSON.parse(code);
      if (options?.requireMapping && (!parsed || typeof parsed !== "object" || Array.isArray(parsed))) {
        return { valid: false, message: "Must be a JSON object", line: 1 };
      }
      return { valid: true, message: "Valid JSON" };
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      const lineMatch = rawMsg.match(/line\s+(\d+)/i);
      const posMatch = rawMsg.match(/position\s+(\d+)/i);
      const line = lineMatch
        ? Number(lineMatch[1])
        : posMatch
          ? lineFromOffset(code, Number(posMatch[1]))
          : undefined;
      return { valid: false, message: rawMsg.split("\n")[0] ?? "Invalid JSON", line };
    }
  }

  const doc = parseDocument(code);
  const firstError = doc.errors[0];
  if (firstError) {
    const line = firstError.linePos?.[0]?.line;
    const summary = (firstError.message.split("\n")[0] ?? "Invalid YAML").trim();
    return { valid: false, message: summary, line };
  }
  if (options?.requireMapping && !isMap(doc.contents)) {
    return { valid: false, message: "Must contain named entries (YAML mapping)", line: 1 };
  }
  return { valid: true, message: "Valid YAML" };
}

export function formatCode(
  code: string,
  language: CodeLanguage,
): { ok: true; text: string } | { ok: false; error: string } {
  if (!code.trim()) return { ok: true, text: "" };
  if (language === "json") {
    try {
      const parsed: unknown = JSON.parse(code);
      return { ok: true, text: JSON.stringify(parsed, null, 2) };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
  const doc = parseDocument(code);
  const firstError = doc.errors[0];
  if (firstError) {
    return { ok: false, error: firstError.message.split("\n")[0] ?? "Invalid YAML" };
  }
  return { ok: true, text: doc.toString({ indent: 2 }).trimEnd() };
}

export function countCodeEntries(code: string, language: CodeLanguage): number | null {
  if (!code.trim()) return 0;
  if (language === "json") {
    try {
      const parsed: unknown = JSON.parse(code);
      if (Array.isArray(parsed)) return parsed.length;
      if (parsed && typeof parsed === "object") return Object.keys(parsed).length;
      return null;
    } catch {
      return null;
    }
  }
  const doc = parseDocument(code);
  if (doc.errors.length > 0) return null;
  if (isMap(doc.contents)) return doc.contents.items.length;
  return null;
}
