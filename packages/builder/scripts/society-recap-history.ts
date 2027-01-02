import type { ChatMessage } from "./chat-adapter.ts";

export const RECENT = "Recent actions and words. Check these against older plans. ";

// Only compare whole dated entries. A pipe in someone's words or an
// unfinished quotation makes the boundary ambiguous. Keep that recap.
const balanced = (text: string) => !/[“”]/u.test(text.replace(/“[^“”]*”/gu, ""));

/** Reading the last few turns can reprint a rolling reminder at every
 * observation. Keep its latest copy, preserving multiplicity inside one
 * snapshot. Never deduplicate speech events, decisions or tool results.
 * Start afresh on each request, after trimming the history window. */
export function recapHistory(messages: readonly ChatMessage[]): ChatMessage[] {
  const later = new Map<string, number>();
  return messages.slice().reverse().map(m => {
    if (m.role !== "user") return m;
    const text = m.content, start = text.indexOf(RECENT);
    if (start < 0 || start !== text.lastIndexOf(RECENT)) return m;
    const end = text.indexOf("\n", start), stop = end < 0 ? text.length : end;
    if (!balanced(text.slice(text.lastIndexOf("\n", start) + 1, start))) return m;
    const entries = text.slice(start + RECENT.length, stop).split(" | ");
    if (!entries.every(balanced)) return m;
    const counts = new Map<string, number>();
    const keep = entries.filter(entry => {
      if (!/^\d\d:\d\d \S/u.test(entry)) return true;
      const n = (counts.get(entry) ?? 0) + 1;
      counts.set(entry, n);
      return n > (later.get(entry) ?? 0);
    });
    for (const [key, n] of counts) later.set(key, Math.max(n, later.get(key) ?? 0));
    if (keep.length === entries.length) return m;
    const replacement = keep.length ? RECENT + keep.join(" | ") : "";
    return { ...m, content: text.slice(0, start) + replacement + text.slice(stop) };
  }).reverse();
}
