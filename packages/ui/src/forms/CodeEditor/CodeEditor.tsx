// Reusable syntax-highlighted code editor for YAML and JSON with synced line numbers,
// exact caret/scroll alignment, 2-space Tab indentation, Format/Copy actions, and live validation.
import * as React from "react";
import { CopyButton } from "../../primitives/CopyButton/index.ts";
import { Icon } from "../../icons/Icon.tsx";
import {
  formatCode,
  tokenizeCode,
  validateCode,
  type CodeLanguage,
} from "./code-highlight.ts";

export interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language?: CodeLanguage | undefined;
  name?: string | undefined;
  label?: string | undefined;
  placeholder?: string | undefined;
  requireMapping?: boolean | undefined;
  minHeight?: number | undefined;
  className?: string | undefined;
}

interface CursorPos {
  line: number;
  col: number;
}

function cursorFromOffset(text: string, offset: number): CursorPos {
  const before = text.slice(0, Math.max(0, offset));
  const lastNl = before.lastIndexOf("\n");
  const line = before.split("\n").length;
  const col = lastNl === -1 ? before.length + 1 : before.length - lastNl;
  return { line, col };
}

export function CodeEditor({
  value,
  onChange,
  language = "yaml",
  name,
  label,
  placeholder,
  requireMapping = false,
  minHeight = 300,
  className = "",
}: CodeEditorProps): React.JSX.Element {
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const preRef = React.useRef<HTMLPreElement>(null);
  const gutterRef = React.useRef<HTMLDivElement>(null);
  const pendingSelection = React.useRef<{ start: number; end: number } | null>(null);

  const [cursor, setCursor] = React.useState<CursorPos>({ line: 1, col: 1 });
  const [formatted, setFormatted] = React.useState(false);

  const lines = React.useMemo(() => tokenizeCode(value, language), [value, language]);
  const validation = React.useMemo(
    () => validateCode(value, language, { requireMapping }),
    [value, language, requireMapping],
  );

  React.useLayoutEffect(() => {
    const sel = pendingSelection.current;
    const ta = textareaRef.current;
    if (!sel || !ta) return;
    pendingSelection.current = null;
    ta.setSelectionRange(sel.start, sel.end);
    setCursor(cursorFromOffset(ta.value, sel.start));
  }, [value]);

  React.useEffect(() => {
    if (!formatted) return;
    const id = setTimeout(() => setFormatted(false), 1400);
    return () => clearTimeout(id);
  }, [formatted]);

  function syncScroll(): void {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  }

  function updateCursor(): void {
    const ta = textareaRef.current;
    if (!ta) return;
    setCursor(cursorFromOffset(ta.value, ta.selectionStart ?? 0));
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key !== "Tab") return;
    event.preventDefault();
    const ta = event.currentTarget;
    const start = ta.selectionStart ?? 0;
    const end = ta.selectionEnd ?? 0;

    if (event.shiftKey) {
      const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
      const lineSlice = value.slice(lineStart);
      const remove = lineSlice.startsWith("  ") ? 2 : lineSlice.startsWith(" ") ? 1 : 0;
      if (remove === 0) return;
      const next = value.slice(0, lineStart) + value.slice(lineStart + remove);
      pendingSelection.current = {
        start: Math.max(lineStart, start - remove),
        end: Math.max(lineStart, end - remove),
      };
      onChange(next);
      return;
    }

    const next = value.slice(0, start) + "  " + value.slice(end);
    pendingSelection.current = { start: start + 2, end: start + 2 };
    onChange(next);
  }

  function handleFormat(): void {
    const result = formatCode(value, language);
    if (!result.ok) return;
    onChange(result.text);
    setFormatted(true);
  }

  const lineCount = Math.max(1, lines.length);
  const statusClass = validation.valid
    ? validation.empty
      ? "is-empty"
      : "is-valid"
    : "is-invalid";
  const statusText = validation.valid
    ? validation.message
    : validation.line
      ? `Line ${validation.line}: ${validation.message}`
      : validation.message;

  return (
    <div
      className={"ui-code-editor" + (validation.valid ? "" : " is-invalid") + (className ? " " + className : "")}
      style={{ "--code-min-h": `${minHeight}px` } as React.CSSProperties}
    >
      <div className="ui-code-toolbar">
        <div className="ui-code-toolbar-left">
          <span className="ui-code-lang">{language.toUpperCase()}</span>
          {label && <span className="ui-code-label">{label}</span>}
        </div>
        <div className="ui-code-toolbar-right">
          <button
            type="button"
            className="ui-code-action"
            onClick={handleFormat}
            disabled={!value.trim() || !validation.valid}
            title={`Format ${language.toUpperCase()}`}
          >
            <Icon name={formatted ? "check" : "code"} />
            <span>{formatted ? "Formatted" : "Format"}</span>
          </button>
          <CopyButton text={value} label="Copy" />
        </div>
      </div>

      <div className="ui-code-body">
        <div className="ui-code-gutter" ref={gutterRef} aria-hidden="true">
          {lines.map((_, index) => (
            <span
              key={index}
              className={"ui-code-ln" + (validation.line === index + 1 ? " is-error" : "")}
            >
              {index + 1}
            </span>
          ))}
        </div>

        <div className="ui-code-stage">
          <pre className="ui-code-highlight" ref={preRef} aria-hidden="true">
            {lines.map((tokens, lineIndex) => (
              <span
                key={lineIndex}
                className={"ui-code-line" + (validation.line === lineIndex + 1 ? " is-error" : "")}
              >
                {tokens.length > 0 ? (
                  tokens.map((tok, tokIndex) => (
                    <span key={tokIndex} className={"tok-" + tok.kind}>
                      {tok.text}
                    </span>
                  ))
                ) : (
                  "\u200b"
                )}
              </span>
            ))}
          </pre>

          <textarea
            ref={textareaRef}
            name={name}
            className="ui-code-input"
            aria-label={label ? `${label} (${language.toUpperCase()})` : `${language.toUpperCase()} editor`}
            value={value}
            placeholder={placeholder}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            wrap="off"
            onChange={(event) => {
              onChange(event.target.value);
              setCursor(cursorFromOffset(event.target.value, event.target.selectionStart ?? 0));
            }}
            onScroll={syncScroll}
            onKeyDown={handleKeyDown}
            onKeyUp={updateCursor}
            onClick={updateCursor}
            onSelect={updateCursor}
          />
        </div>
      </div>

      <div className="ui-code-footer">
        <span className={"ui-code-status " + statusClass} role="status" aria-live="polite">
          <span className="ui-code-dot" aria-hidden="true" />
          <span className="ui-code-status-text" title={statusText}>
            {statusText}
          </span>
        </span>
        <span className="ui-code-meta">
          Ln {cursor.line}, Col {cursor.col} · {lineCount} {lineCount === 1 ? "line" : "lines"}
        </span>
      </div>
    </div>
  );
}
