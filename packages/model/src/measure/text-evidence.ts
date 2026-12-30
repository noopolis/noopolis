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
  const records = sent.map(s => {
    const messageId = s.messageId ?? "";
    const presentations = shown.get(messageId) ?? [];
    const event = presentations[0];
    const reason = !messageId ? "" : ids.has(messageId) ? "duplicate sent message id"
      : presentations.length > 1 ? "multiple first presentations" : !event ? ""
      : event.agent !== s.to || event.from !== s.agent ? "wrong participants"
      : event.text !== s.text ? "different message content"
      : event.t < s.t || (event.t === s.t && (trace.simSecondsPerTick || event.seq <= (s.seq ?? 0))) ? "message available too early"
      : event.via === "prompt" && !inPrompt(event) ? "missing from recipient prompt" : "";
    if (reason) errors.push({ clock: s.clock, agent: s.agent, place: s.place, summary: messageId + " — " + reason });
    if (messageId) ids.add(messageId);
    const status = reason ? "inconsistent" : !messageId ? "unknown" : event ? "presented" : "no-presentation-recorded";
    return { agent: s.agent, to: s.to ?? "", clock: s.clock, messageId, status,
      afterSec: event ? event.t - s.t : null, via: event?.via ?? null, observedAfterSec: Math.max(0, end - s.t) };
  });
  const verified = new Set(records.filter(r => r.status === "presented").map(r => r.messageId));
  const timing = textTiming(trace, sent, verified);
  return { records, timing, errors: [...errors, ...timing.errors], checked: records.filter(r => r.status === "presented" || r.status === "inconsistent").length,
    unlinked: (trace.textPresentations ?? []).filter(e => !ids.has(e.messageId)).length };
}
