import { objectRow } from "./recorded-endpoint.ts";

// Match one known archived prompt format. Do not import private Builder
// code or reformat an old request using the current engine.
const marker = "Recent actions and words. Check these against older plans. ";
const observation = /(?:^|\n)(Earlier|Current) observation\n/gu;
const stamp = /^(?:Day ([1-9]\d*)(?: \([A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}\))?, )?((?:[01]\d|2[0-3]):[0-5]\d)\.(?=\s|$)/u;

function observationStart(text: string) {
  if (text.startsWith("Memories:\n- ")) {
    const split = text.indexOf("\n\n");
    return split < 0 ? -1 : split + 2;
  }
  if (text.startsWith("New memory: ")) return text.indexOf("\n") + 1;
  return 0;
}
const balanced = (text: string) => !/[“”]/u.test(text.replace(/“[^“”]*”/gu, ""));
const datedQuote = /^\d\d:\d\d you said “([^“”|\r\n]+)”$/u;

function speech(text: string) {
  let a: unknown;
  try { a = JSON.parse(text); } catch { return; }
  if (!objectRow(a) || a.name !== "say" || !objectRow(a.arguments) || Object.hasOwn(a.arguments, "on")
    || typeof a.arguments.text !== "string" || !a.arguments.text.trim() || text !== JSON.stringify(a)) return;
  // The historical reminder clips at 145 UTF-16 units. An exact match at
  // the boundary may be only the beginning of a different utterance.
  if (a.arguments.text.length >= 145 || /[“”|\r\n]/u.test(a.arguments.text)) return;
  return a.arguments.text;
}

function lines(text: string, after: number) {
  const start = text.indexOf(marker);
  if (start < after || start !== text.lastIndexOf(marker)) return;
  const end = text.indexOf("\n", start);
  const stop = end < 0 ? text.length : end;
  const lead = text.slice(text.lastIndexOf("\n", start) + 1, start);
  const body = text.slice(start + marker.length, stop);
  const entries = body.split(" | ");
  if (!balanced(lead) || !entries.every(line => balanced(line) && !line.includes("|"))) return;
  return { start, stop, entries };
}

/** Delete a whole dated reminder only if both the local action and its
 * success are still present earlier in this request. No current reply,
 * reconstructed action or hindsight about the scene is an input. */
export function compactReminders(request: Record<string, unknown>) {
  const copy = structuredClone(request);
  const messages: unknown[] = Array.isArray(copy.messages) ? copy.messages : [];
  const keep = () => ({ request, removed: 0 });
  const spoken = new Map<string, number>(), mentions = new Map<string, number>();
  const edits: { m: Record<string, unknown>; text: string; start: number; stop: number; entries: string[]; eligible: Set<string> }[] = [];
  let clock: string | undefined, day: string | undefined, current = 0;
  for (const [i, m] of messages.entries()) {
    if (!objectRow(m) || typeof m.content !== "string") return keep();
    const text = m.content;
    if (m.role === "system") continue;
    if (m.role === "assistant") {
      const next = messages[i + 1], words = speech(text);
      if (clock && words && objectRow(next) && next.role === "user" && typeof next.content === "string"
        && /^Result: Said aloud\.(?:\s|$)/u.test(next.content)) {
        const key = clock + " you said “" + words + "”";
        spoken.set(key, (spoken.get(key) ?? 0) + 1);
      }
      continue;
    }
    if (m.role !== "user") return keep();
    const headers = [...text.matchAll(observation)];
    if (!headers.length && text.startsWith("Result: ") && !text.includes(" observation\n") && !text.includes(marker)) continue;
    const header = headers[0];
    if (!header || headers.length !== 1 || current) return keep();
    if (header[1] === "Current") current++;
    const base = header.index + header[0].length, skip = observationStart(text.slice(base));
    if (skip < 0) return keep();
    const found = stamp.exec(text.slice(base + skip));
    if (!found?.[2] || (clock && found[2] < clock) || (day && found[1] && day !== found[1])) return keep();
    day = found[1] ?? day;
    clock = found[2];
    const section = lines(text, base + skip + found[0].length);
    if (!section) continue;
    const eligible = new Set<string>();
    for (const entry of section.entries) if (datedQuote.test(entry)) {
      mentions.set(entry, (mentions.get(entry) ?? 0) + 1);
      if (spoken.get(entry) === 1) eligible.add(entry);
    }
    if (eligible.size) edits.push({ m, text, ...section, eligible });
  }
  if (current !== 1) return keep();
  let removed = 0;
  for (const { m, text, start, stop, entries, eligible } of edits) {
    const rest = entries.filter(e => !eligible.has(e) || mentions.get(e) !== 1 || spoken.get(e) !== 1);
    if (rest.length === entries.length) continue;
    removed += entries.length - rest.length;
    m.content = text.slice(0, start) + (rest.length ? marker + rest.join(" | ") : "") + text.slice(stop);
  }
  return { request: copy, removed };
}
