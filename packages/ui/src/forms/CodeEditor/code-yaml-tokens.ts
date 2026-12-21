// YAML syntax highlighting line by line: keys, scalars, flow collections, block scalars and comments.
import { YAML_BLOCK_HEADER_RE, pushToken, readQuoted, classifyScalar, type CodeToken } from "./code-tokens.ts";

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

export function tokenizeYamlLines(lines: string[]): CodeToken[][] {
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
