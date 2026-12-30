import { MOLTNET } from "../moltnet/moltnet-types.ts";
import { textTiming } from "./text-timing.ts";
import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, TextPresentation } from "./behavior-types.ts";

/** Absence of a presentation may mean no phone, sleep, an unfinished run or old instrumentation.
 * A matched event verifies the ordering, addressee and text. It says nothing about comprehension. */
export function textEvidence(trace: BehaviorTrace) {
  const sent = trace.speech.filter(s => s.kind === "phone");
  const end = traceStart(trace) + trace.durationSec;
  const shown = new Map<string, TextPresentation[]>();
  const errors: { agent: string; clock: string; place: string; summary: string }[] = [];
  const ids = new Set<string>();
  for (const message of trace.textPresentations ?? []) {
    if (message.messageId) {
      const rows = shown.get(message.messageId) ?? [];
      rows.push(message);
      shown.set(message.messageId, rows);
    }
  }
  // Match the actual inbox entry. The same words in a recollection or another
  // person's text cannot verify presentation. Older traces lack a rendered sender.
  const used = new Map<number, Set<number>>();
  function inPrompt(event: TextPresentation) {
    for (const [index, w] of trace.sense.entries()) {
      if (w.agent !== event.agent || w.t !== event.t || (w.seq ?? 0) <= event.seq) continue;
      const taken = used.get(index) ?? new Set<number>();
      for (const m of w.text.matchAll(/Text message from ([^“”\n]+?): “/gu)) {
        if (taken.has(m.index) || (event.sender && m[1] !== event.sender)) continue;
        if (!w.text.startsWith(event.text + "”", m.index + m[0].length)) continue;
        taken.add(m.index);
        used.set(index, taken);
        return true;
      }
    }
    return false;
  }
  const readLines = new Map<number, Set<number>>();
  function inRead(event: TextPresentation) {
    // The reader can inspect several sources at once. Only the phone section
    // counts, and an unrelated later visit to the inbox cannot satisfy this read.
    const read = trace.action.find(a => a.agent === event.agent && (a.seq ?? 0) > event.seq && a.outcomeSource);
    const details = read?.read;
    if (!event.readId && !details && !trace.sense.some(w => w.agent === event.agent && w.t === event.t)
      && !trace.mind.some(d => d.agent === event.agent && d.kind === "decision" && d.outcome)) return null;
    if (!read || !details || !read.ok || read.verb !== "read" || read.t !== event.t || details.id !== event.readId
        || details.status !== "content" || !["", "phone"].includes(details.from.toLowerCase())) return false;
    if (!event.sender) return event.readId ? false : null;
    const header = "To your phone, on " + MOLTNET + ":\n";
    const index = read.result.startsWith(header) ? 0 : read.result.indexOf("\n" + header) + 1;
    if (!read.result.startsWith(header, index)) return false;
    const taken = readLines.get(read.seq ?? 0) ?? new Set<number>();
    const expected = "- " + event.sender + ": “" + event.text + "”";
    for (const m of read.result.matchAll(/^- /gmu)) {
      if (m.index < index + header.length || taken.has(m.index) || !read.result.startsWith(expected, m.index)) continue;
      if (!/^(?: \(text only, no attachments\))?(?:\n|$)/u.test(read.result.slice(m.index + expected.length))) continue;
      taken.add(m.index);
      readLines.set(read.seq ?? 0, taken);
      return true;
    }
    return false;
  }
  const records = sent.map(s => {
    const messageId = s.messageId ?? "";
    const presentations = shown.get(messageId) ?? [];
    const event = presentations[0];
    const read = event?.via === "read" ? inRead(event) : undefined;
    const reason = !messageId ? "" : ids.has(messageId) ? "duplicate sent message id"
      : presentations.length > 1 ? "multiple first presentations" : !event ? ""
      : event.agent !== s.to || event.from !== s.agent ? "wrong participants"
      : event.text !== s.text ? "different message content"
      : event.t < s.t || (event.t === s.t && (trace.simSecondsPerTick || event.seq <= (s.seq ?? 0))) ? "message available too early"
      : read === false ? "missing from recipient inbox result"
      : event.via === "prompt" && (event.readId || !inPrompt(event)) ? "missing from recipient prompt" : "";
    if (reason) errors.push({ clock: s.clock, agent: s.agent, place: s.place, summary: messageId + " — " + reason });
    if (messageId) ids.add(messageId);
    const status = reason ? "inconsistent" : !messageId ? "unknown" : read === null ? "unverified-read"
      : event ? "presented" : "no-presentation-recorded";
    return { agent: s.agent, to: s.to ?? "", clock: s.clock, messageId, status,
      afterSec: event ? event.t - s.t : null, via: event?.via ?? null, observedAfterSec: Math.max(0, end - s.t) };
  });
  const verified = new Set(records.filter(r => r.status === "presented").map(r => r.messageId));
  const timing = textTiming(trace, sent, verified);
  return { records, timing, errors: [...errors, ...timing.errors], checked: records.filter(r => r.status === "presented" || r.status === "inconsistent").length,
    unlinked: (trace.textPresentations ?? []).filter(e => !ids.has(e.messageId)).length };
}
