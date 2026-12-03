// Pure JSON and YAML syntax tokenizer, live validator, formatter, and entry counter.
// Domain-free: used by CodeEditor and unit-tested directly.
import { isMap, parseDocument } from "yaml";

export type CodeLanguage = "yaml" | "json";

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

export interface CodeValidation {
  valid: boolean;
  empty?: boolean;
  message: string;
  line?: number | undefined;
}

const NUMBER_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const JSON_NUMBER_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/;
const YAML_BLOCK_HEADER_RE = /^([|>][+-]?\d*)(\s*)(#.*)?$/;

function pushToken(tokens: CodeToken[], kind: CodeTokenKind, text: string): void {
  if (!text) return;
  const prev = tokens[tokens.length - 1];
  if (prev && prev.kind === kind) {
    prev.text += text;
  } else {
    tokens.push({ kind, text });
  }
}

function readQuoted(line: string, start: number, quote: string): number {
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

function classifyScalar(raw: string): CodeTokenKind {
  if (raw === "true" || raw === "false") return "boolean";
  if (raw === "null" || raw === "~") return "null";
  if (NUMBER_RE.test(raw)) return "number";
  return "string";
}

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

function tokenizeYamlFlow(text: string, tokens: CodeToken[]): void {
  let i = 0;
  while (i < text.length) {
    const ch = text[i] ?? "";
    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < text.length && /\s/.test(text[j] ?? "")) j += 1;
      pushToken(tokens, "plain", text.slice(i, j));
      i = j;
      continue;
    }
    if (ch === "#" && (i === 0 || /\s/.test(text[i - 1] ?? ""))) {
      pushToken(tokens, "comment", text.slice(i));
      break;
    }
    if (ch === '"' || ch === "'") {
      const end = readQuoted(text, i, ch);
      let look = end;
      while (look < text.length && /\s/.test(text[look] ?? "")) look += 1;
      pushToken(tokens, text[look] === ":" ? "key" : "string", text.slice(i, end));
      i = end;
      continue;
    }
    if ("{}[]:,".includes(ch)) {
      pushToken(tokens, "punctuation", ch);
      i += 1;
      continue;
    }
    let j = i;
    while (j < text.length && !"{}[]:,#".includes(text[j] ?? "")) j += 1;
    const segment = text.slice(i, j);
    const trimmed = segment.trim();
    if (!trimmed) {
      pushToken(tokens, "plain", segment);
    } else {
      const leadLen = segment.length - segment.trimStart().length;
      const trailLen = segment.length - segment.trimEnd().length;
      if (leadLen) pushToken(tokens, "plain", segment.slice(0, leadLen));
      const isKey = text[j] === ":";
      pushToken(tokens, isKey ? "key" : classifyScalar(trimmed), trimmed);
      if (trailLen) pushToken(tokens, "plain", segment.slice(segment.length - trailLen));
    }
    i = j;
  }
}

function splitInlineComment(text: string): [string, string] {
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "#" && i > 0 && /\s/.test(text[i - 1] ?? "")) {
      return [text.slice(0, i), text.slice(i)];
    }
  }
  return [text, ""];
}

function tokenizeYamlValue(rest: string, tokens: CodeToken[]): boolean {
  if (!rest) return false;
  const leadLen = rest.length - rest.trimStart().length;
  if (leadLen) pushToken(tokens, "plain", rest.slice(0, leadLen));
  const body = rest.slice(leadLen);
  if (!body) return false;

  if (body.startsWith("#")) {
    pushToken(tokens, "comment", body);
    return false;
  }

  const blockMatch = body.match(YAML_BLOCK_HEADER_RE);
  if (blockMatch) {
    pushToken(tokens, "punctuation", blockMatch[1] ?? "");
    if (blockMatch[2]) pushToken(tokens, "plain", blockMatch[2]);
    if (blockMatch[3]) pushToken(tokens, "comment", blockMatch[3]);
    return true;
  }

  if (body.startsWith("{") || body.startsWith("[")) {
    tokenizeYamlFlow(body, tokens);
    return false;
  }

  if (body.startsWith('"') || body.startsWith("'")) {
    const end = readQuoted(body, 0, body[0] ?? '"');
    pushToken(tokens, "string", body.slice(0, end));
    const tail = body.slice(end);
    if (tail) {
      const [before, comment] = splitInlineComment(tail);
      if (before) pushToken(tokens, "plain", before);
      if (comment) pushToken(tokens, "comment", comment);
    }
    return false;
  }

  const [before, comment] = splitInlineComment(body);
  const trimmed = before.trimEnd();
  const trailingSpace = before.slice(trimmed.length);
  if (trimmed) pushToken(tokens, classifyScalar(trimmed), trimmed);
  if (trailingSpace) pushToken(tokens, "plain", trailingSpace);
  if (comment) pushToken(tokens, "comment", comment);
  return false;
}

function findYamlMappingColon(text: string): number {
  if (!text) return -1;
  const first = text[0];
  if (first === '"' || first === "'") {
    const end = readQuoted(text, 0, first);
    if (text[end] === ":" && (end + 1 === text.length || /\s/.test(text[end + 1] ?? ""))) {
      return end;
    }
    return -1;
  }
  if (first === "{" || first === "[" || first === "#") return -1;
  for (let i = 1; i < text.length; i += 1) {
    if (text[i] === ":" && (i + 1 === text.length || /\s/.test(text[i + 1] ?? ""))) {
      return i;
    }
    if (text[i] === "#" && /\s/.test(text[i - 1] ?? "")) return -1;
  }
  return -1;
}

function tokenizeYamlLines(lines: string[]): CodeToken[][] {
  const result: CodeToken[][] = [];
  let blockIndent: number | null = null;

  for (const line of lines) {
    const tokens: CodeToken[] = [];
    const indentLen = line.length - line.trimStart().length;
    const trimmed = line.slice(indentLen);

    if (blockIndent !== null) {
      if (!trimmed) {
        if (line) pushToken(tokens, "plain", line);
        result.push(tokens);
        continue;
      }
      if (indentLen > blockIndent) {
        if (indentLen) pushToken(tokens, "plain", line.slice(0, indentLen));
        pushToken(tokens, "string", trimmed);
        result.push(tokens);
        continue;
      }
      blockIndent = null;
    }

    if (indentLen) pushToken(tokens, "plain", line.slice(0, indentLen));
    if (!trimmed) {
      result.push(tokens);
      continue;
    }

    if (trimmed.startsWith("#")) {
      pushToken(tokens, "comment", trimmed);
      result.push(tokens);
      continue;
    }

    if (/^(?:---|\.\.\.)(?:\s|$)/.test(trimmed)) {
      pushToken(tokens, "punctuation", trimmed.slice(0, 3));
      const tail = trimmed.slice(3);
      if (tail) tokenizeYamlValue(tail, tokens);
      result.push(tokens);
      continue;
    }

    let content = trimmed;
    let effectiveIndent = indentLen;
    if (content === "-" || (content.startsWith("-") && /\s/.test(content[1] ?? ""))) {
      pushToken(tokens, "punctuation", "-");
      const afterDash = content.slice(1);
      const spaceLen = afterDash.length - afterDash.trimStart().length;
      if (spaceLen) pushToken(tokens, "plain", afterDash.slice(0, spaceLen));
      content = afterDash.slice(spaceLen);
      effectiveIndent += 1 + spaceLen;
    }

    if (!content) {
      result.push(tokens);
      continue;
    }

    const colonIndex = findYamlMappingColon(content);
    if (colonIndex > 0) {
      pushToken(tokens, "key", content.slice(0, colonIndex));
      pushToken(tokens, "punctuation", ":");
      const enteredBlock = tokenizeYamlValue(content.slice(colonIndex + 1), tokens);
      if (enteredBlock) blockIndent = effectiveIndent;
    } else {
      const enteredBlock = tokenizeYamlValue(content, tokens);
      if (enteredBlock) blockIndent = effectiveIndent;
    }

    result.push(tokens);
  }

  return result;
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
