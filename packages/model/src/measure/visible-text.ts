import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";

/** Review the line that left the speaker, never a partially heard copy.
 * These are concrete rendering artifacts. A fragment, punctuation, emoji,
 * false start or a long pause by itself says nothing about serialization. */
export function textArtifact(text: string) {
  if (!/[^\s\p{Cc}\p{Cf}]/u.test(text)) return "no visible text";
  if (/[\uFFFD\p{Cs}]/u.test(text)) return "damaged character";
  if (/(?:^|\s)\\\s*$/u.test(text)) return "stray final backslash";
  if (/<\/?tool_call>|<\|(?:im_end|eot_id|endoftext)\|>/iu.test(text)) return "model delimiter";
  if (/^\s*\{/u.test(text)) {
    try {
      const value: unknown = JSON.parse(text);
      if (value && typeof value === "object" && "name" in value && typeof value.name === "string" &&
        ("arguments" in value || "parameters" in value)) return "action object";
    } catch { /* An ordinary line can start with a brace. */ }
  }
  return null;
}

type Line = Pick<SpeechEvent, "agent" | "kind" | "clock" | "t" | "seq" | "text">;
export function visibleText(lines: readonly Line[], blank: BehaviorTrace["blankOutputs"] = []) {
  const rows = lines.flatMap(({ agent, kind, clock, t, seq, text }) => {
    const issue = textArtifact(text);
    return issue ? [{ agent, kind, clock, t, seq: seq ?? null, issue }] : [];
  });
  const issues = blank.map(({ agent, kind, t, clock, seq, missing }) => ({ agent, kind, clock, t, seq: seq ?? null,
    issue: missing ? "missing output field" : "no visible text" }));
  return { checked: lines.length + blank.length, rows: [...rows, ...issues].sort((a, b) => a.t - b.t || (a.seq ?? Infinity) - (b.seq ?? Infinity)) };
}
