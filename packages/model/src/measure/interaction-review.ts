import type { ActionEvent, BehaviorTrace, SpeechEvent } from "./behavior-types.ts";

const normalize = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const target = (s: string) => normalize(s).replace(/^(?:the|an?) /, "");
const key = (place: string, item: string) => JSON.stringify([place, target(item)]);
const order = (a: { t: number; seq?: number }, b: { t: number; seq?: number }) => a.t - b.t || (a.seq ?? 0) - (b.seq ?? 0);

/** Repeated attempts to pick up a named object in one place, possibly across people or rooms.
 * An observed offer, deposit or receipt ends the series. Other changes in availability might be unobserved. */
function pickupRetries(trace: BehaviorTrace) {
  const current = new Map<string, ActionEvent[]>(), groups: ActionEvent[][] = [];
  const rows = [
    ...trace.action.filter(a => a.verb === "take" || a.verb === "pick"),
    ...trace.transfers ?? [],
  ].sort(order);
  for (const row of rows) {
    if (!row.item || !row.place) continue;
    const name = key(row.place, row.item);
    if (!("verb" in row) || row.ok) { current.delete(name); continue; }
    const list = current.get(name);
    if (!list || row.t - (list.at(-1)?.t ?? 0) > 300) {
      const group = [row];
      groups.push(group);
      current.set(name, group);
    } else list.push(row);
  }
  return groups.flatMap(rows => {
    const first = rows[0], last = rows.at(-1);
    if (!first || !last || rows.length < 2) return [];
    return [{ item: first.item, place: first.place, clock: first.clock, durationSec: last.t - first.t, attempts: rows.length,
      people: [...new Set(rows.map(row => row.agent))], details: rows.map(({ agent, clock, room, result }) => ({ agent, clock, room, result })) }];
  });
}

/** Referring to a control immediately after an unsuccessful physical action may be a break in character.
 * Even a button can be an ordinary object. Preserve the context for review. */
function interfaceSpeech(trace: BehaviorTrace) {
  const failed = trace.action.filter(row => !row.ok && ["go", "take", "hand", "use"].includes(row.verb));
  const mentions = /\b(?:button|menu|inventory|interface|click|command|verb list|tool call|selectable|action slot|option (?:to|for))\b/i;
  return trace.speech.flatMap(line => {
    if (!mentions.test(line.text)) return [];
    const attempt = failed.findLast(a => a.agent === line.agent && order(a, line) < 0 && line.t - a.t <= 15);
    return attempt ? [{ agent: line.agent, clock: line.clock, text: line.text, attemptedAt: attempt.clock,
      place: attempt.place, verb: attempt.verb, item: attempt.item || attempt.to, result: attempt.result }] : [];
  });
}

/** A question about someone's whereabouts after a recent face-to-face exchange can also be a reasonable
 * attempt to find them again. Match literal ids only. Phone, ambient speech and hearsay do not establish contact. */
function whereabouts(trace: BehaviorTrace) {
  const contacts = new Map<string, Map<string, SpeechEvent>>();
  const remember = (a: string, b: string, line: SpeechEvent) => {
    const recent = contacts.get(a) ?? new Map<string, SpeechEvent>();
    recent.set(b, line);
    contacts.set(a, recent);
  };
  const rows = [];
  for (const line of trace.speech) {
    if (line.kind !== "say") continue;
    if (/[?¿？]/u.test(line.text)) {
      const text = " " + normalize(line.text) + " ";
      for (const [other, contact] of contacts.get(line.agent) ?? []) {
        if (other === line.to || line.t - contact.t > 60) continue;
        const name = normalize(other);
        if (!name || !["where is ", "wheres ", "have you seen ", "did you see ", "donde esta ", "viste a "].some(prefix => text.includes(" " + prefix + name + " "))
          && ![" in ", " here ", " home ", " around "].some(s => text.includes(" is " + name + s))) continue;
        rows.push({ agent: line.agent, other, clock: line.clock, text: line.text, contactAt: contact.clock,
          contactPlace: contact.place, afterSec: line.t - contact.t });
      }
    }
    if (line.to && line.heardBy?.[line.to] === "clear") {
      remember(line.agent, line.to, line);
      remember(line.to, line.agent, line);
    }
  }
  return rows;
}

/** Screens to direct a reviewer, never thresholds for how quiet, sociable or successful a person ought to be. */
export function reviewOpportunities(trace: BehaviorTrace) {
  return { pickupRetries: pickupRetries(trace), interfaceSpeech: interfaceSpeech(trace), whereabouts: whereabouts(trace) };
}
