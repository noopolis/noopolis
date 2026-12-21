// Where each value of a JSON text starts, by JSON Pointer, so a diagnostic can name a line and column. The text is
// assumed to parse (JSON.parse first); this scanner only walks it.

export interface Position { line: number; column: number }

const escape = (key: string): string => key.replace(/~/g, "~0").replace(/\//g, "~1");

/** The 1-based line and column of every value in `text`, keyed by JSON Pointer ("" is the document). */
export function locate(text: string): Map<string, Position> {
  const found = new Map<string, Position>();
  let i = 0, line = 1, lineStart = 0;
  const here = (): Position => ({ line, column: i - lineStart + 1 });
  const space = (): void => {
    for (; i < text.length && /\s/u.test(text.charAt(i)); i++) if (text.charAt(i) === "\n") { line++; lineStart = i + 1; }
  };
  const string = (): string => {
    const start = i++;
    for (; i < text.length && text.charAt(i) !== '"'; i++) if (text.charAt(i) === "\\") i++;
    i++;
    return JSON.parse(text.slice(start, i)) as string;
  };
  const value = (pointer: string): void => {
    space();
    found.set(pointer, here());
    const c = text.charAt(i);
    if (c === "{" || c === "[") {
      const close = c === "{" ? "}" : "]";
      i++;
      space();
      for (let n = 0; i < text.length && text.charAt(i) !== close; n++) {
        let key = String(n);
        if (c === "{") {
          key = escape(string());
          space();
          i++; // the colon
        }
        value(pointer + "/" + key);
        space();
        if (text.charAt(i) === ",") i++;
        space();
      }
      i++;
    } else if (c === '"') string();
    else for (; i < text.length && /[^\s,\]}]/u.test(text.charAt(i)); i++);
  };
  value("");
  return found;
}

/** The line and column of a JSON.parse error in `text`, read from the engine's message. */
export function syntaxPosition(text: string, error: unknown): Position {
  const message = error instanceof Error ? error.message : "";
  const lineColumn = /line (\d+) column (\d+)/u.exec(message);
  if (lineColumn) return { line: Number(lineColumn[1]), column: Number(lineColumn[2]) };
  const at = /position (\d+)/u.exec(message);
  const offset = at ? Number(at[1]) : text.length;
  const before = text.slice(0, offset).split("\n");
  return { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 };
}
