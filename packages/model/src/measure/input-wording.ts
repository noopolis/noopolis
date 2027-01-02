import type { InputWording, SpeechEvent } from "./behavior-types.ts";
import { phraseTokens } from "./phrase-reuse.ts";

const object = (item: unknown): item is Record<string, unknown> => !!item && typeof item === "object" && !Array.isArray(item);
const parts = (s: string) => s.split(/[\r\n]+|\.{2,}|…/u).map(phraseTokens);
const key = (words: string[], i: number) => words.slice(i, i + 6).join(" ");

/** Count a spoken line's most frequent six-word sequence in the actual
 * submitted messages. Keep counts only. Do not join across a missing
 * passage, a newline or a message boundary. Exclude transport and schema. */
export function inputWording(text: string, request: unknown): InputWording | undefined {
  if (!object(request) || !Array.isArray(request.messages) || !request.messages.length) return;
  const candidates = new Map<string, { system: number; conversation: number }>();
  const spoken = parts(text), tokens = spoken.flat();
  for (const row of spoken) for (let j = 0; j + 6 <= row.length; j++) candidates.set(key(row, j), { system: 0, conversation: 0 });
  if (!candidates.size) return;
  let full = 0;
  const complete = " " + tokens.join(" ") + " ";
  for (const msg of request.messages as unknown[]) {
    if (!object(msg) || typeof msg.content !== "string" || typeof msg.role !== "string"
      || !["system", "assistant", "user", "tool"].includes(msg.role)) return;
    for (const line of parts(msg.content)) {
      if (line.length < 6) continue;
      const label = msg.role === "system" ? "system" : "conversation";
      for (let i = 0; i + 6 <= line.length; i++) {
        const match = candidates.get(key(line, i));
        if (match) match[label]++;
      }
      if (spoken.length === 1 && line.length >= tokens.length) {
        const value = " " + line.join(" ") + " ";
        for (let j = value.indexOf(complete); j !== -1; j = value.indexOf(complete, j + 1)) full++;
      }
    }
  }
  // Ties use the earliest sequence in the spoken line.
  let best = { system: 0, conversation: 0 };
  for (const match of candidates.values()) if (match.system + match.conversation > best.system + best.conversation) best = match;
  return { words: tokens.length, peak: best.system + best.conversation, ...best, full };
}

/** Do not copy arbitrary provider fields into evidence. Treat unsupported
 * or inconsistent counters as unavailable, including on legacy runs. */
export function recordedWording(text: string, raw: unknown): { inputWording?: InputWording } {
  if (!object(raw)) return {};
  const { words, peak, system, conversation, full } = raw;
  const count = (v: unknown): v is number => typeof v === "number" && v >= 0 && Number.isSafeInteger(v);
  if (!count(words) || !count(peak) || !count(system) || !count(conversation) || !count(full)
    || peak !== system + conversation || full > peak || words !== phraseTokens(text).length
    || !parts(text).some(row => row.length >= 6) || (full && parts(text).length !== 1)) return {};
  return { inputWording: { words, peak, system, conversation, full } };
}

export function submittedSpeech(lines: readonly SpeechEvent[]) {
  const eligible = lines.filter(s => s.kind === "say" && parts(s.text).some(row => row.length >= 6));
  const rows = eligible.flatMap(s => s.inputWording ? [{ agent: s.agent, line: s.line ?? null, t: s.t, clock: s.clock, ...s.inputWording }] : []);
  return { rows, summary: { eligible: eligible.length, observed: rows.length, missing: eligible.length - rows.length,
    any: rows.filter(r => r.peak > 0).length, repeated: rows.filter(r => r.peak >= 2).length, four: rows.filter(r => r.peak >= 4).length,
    peak: rows.reduce((n, r) => Math.max(n, r.peak), 0), whole: rows.filter(r => r.full > 0).length,
    inSystem: rows.filter(r => r.system > 0).length } };
}
