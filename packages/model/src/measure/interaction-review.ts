import { visibleText } from "./visible-text.ts";
import { taskQuestions } from "./task-questions.ts";
import { doorObservation } from "./door-observation.ts";
import { conversationAfterMove, outsidePlans } from "./followup-observation.ts";
import { speechAfterRefusal, pickupHistory } from "./action-dialogue.ts";
import { taskRepetition } from "./task-repetition.ts";
import { pickupContext } from "./pickup-context.ts";
import { planCoverage, planStarts } from "./plan-starts.ts";
import { taskMentions } from "./task-mentions.ts";
import type { ActionEvent, BehaviorTrace, SpeechEvent } from "./behavior-types.ts";

const normalize = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const target = (s: string) => normalize(s).replace(/^(?:the|an?) /, "");
const key = (place: string, item: string) => JSON.stringify([place, target(item)]);
const order = (a: { t: number; seq?: number }, b: { t: number; seq?: number }) => a.t - b.t || (a.seq ?? 0) - (b.seq ?? 0);

/** Repeated attempts to pick up a named object in one place, possibly across people or rooms.
 * An observed offer, deposit, receipt or successful use ends the series. Other changes in availability might be unobserved. */
function pickupRetries(trace: BehaviorTrace) {
  const current = new Map<string, ActionEvent[]>(), groups: ActionEvent[][] = [];
  const rows = [
    ...trace.action.filter(a => a.verb === "take" || a.verb === "pick" || (a.verb === "use" && a.ok)),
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
    return [{ earlier: first.t, t: last.t, item: first.item, place: first.place, clock: first.clock, durationSec: last.t - first.t, attempts: rows.length,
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
    return attempt ? [{ earlier: attempt.t, t: line.t, agent: line.agent, clock: line.clock, text: line.text, attemptedAt: attempt.clock,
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
        rows.push({ earlier: contact.t, t: line.t, agent: line.agent, other, clock: line.clock, text: line.text, contactAt: contact.clock,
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

/** Show a text alongside the last clear, directed meeting. A follow-up by phone can be entirely normal. */
function textsAfterContact(trace: BehaviorTrace) {
  const recent = new Map<string, SpeechEvent>();
  const rows = [];
  const pair = (a: string, b: string) => JSON.stringify([a, b].sort());
  for (const line of trace.speech) {
    if (!line.to) continue;
    const id = pair(line.agent, line.to);
    if (line.kind === "say" && line.heardBy?.[line.to] === "clear") recent.set(id, line);
    if (line.kind !== "phone") continue;
    const meeting = recent.get(id);
    if (!meeting || line.t - meeting.t > 3600) continue;
    rows.push({ earlier: meeting.t, t: line.t, clock: line.clock, agent: line.agent, to: line.to, text: line.text, afterSec: line.t - meeting.t,
      contact: { agent: meeting.agent, clock: meeting.clock, place: meeting.place, text: meeting.text } });
  }
  return rows;
}

/** Two questions sharing vocabulary with a reply in between. Lexical overlap is weaker than identical intent. */
function recurringQuestions(trace: BehaviorTrace) {
  const ignored = new Set("what whats where when which would could should have there here that this they them your about going just okay with from were been will then over still right also some youre youve dont want need know como donde esta para pero algo".split(" "));
  const topics = (line: SpeechEvent) => {
    const names = normalize(line.agent + " " + line.to).split(" ");
    const clauses = line.text.match(/[^.!?？]+[?？]/gu) ?? [];
    return new Set(normalize(clauses.join(" ")).split(" ").filter(w => w.length >= 4 && !ignored.has(w) && !names.includes(w)));
  };
  const questions = new Map<string, { asked: SpeechEvent; response?: SpeechEvent }>();
  const rows = [];
  for (const line of trace.speech) {
    if (line.kind !== "say" || !line.to) continue;
    const prior = questions.get(JSON.stringify([line.to, line.agent]));
    if (prior && !prior.response) prior.response = line;
    if (!/[?？]/u.test(line.text) || line.heardBy?.[line.to] !== "clear") continue;
    const id = JSON.stringify([line.agent, line.to]);
    const old = questions.get(id);
    if (old?.response && line.t - old.asked.t <= 300) {
      const before = topics(old.asked);
      const responseWords = new Set(normalize(old.response.text).split(" "));
      const same = normalize(old.asked.text) === normalize(line.text);
      const shared = [...topics(line)].filter(w => before.has(w) && (same || responseWords.has(w)));
      if (shared.length) rows.push({ earlier: old.asked.t, t: line.t, agent: line.agent, to: line.to, clock: line.clock, text: line.text, shared,
        earlierAt: old.asked.clock, earlierQuestion: old.asked.text, responseAt: old.response.clock, response: old.response.text,
        replyHeard: old.response.heardBy?.[line.agent] ?? "unconfirmed" });
    }
    questions.set(id, { asked: line });
  }
  return rows;
}

/** A repeated preparation may be for a second person or a different batch. Preserve both completion times. */
function repeatedPreparation(trace: BehaviorTrace) {
  const previous = new Map<string, NonNullable<BehaviorTrace["tasks"]>[number]>();
  const rows = [];
  for (const e of trace.tasks ?? []) {
    if (e.kind !== "completed" || !/^(?:wipe groceries|unpack|make|cook|heat food|write list|set table)\b/iu.test(e.label)) continue;
    const id = JSON.stringify([e.agent, e.place, e.room, normalize(e.label)]);
    const prior = previous.get(id);
    if (prior && prior.taskId !== e.taskId && e.t - prior.t <= 600) {
      const added = (trace.stockChanges ?? []).some(s => s.agent === e.agent && s.kind === "purchased" && order(s, prior) > 0 && order(s, e) < 0);
      const taken = (trace.transfers ?? []).some(t => t.agent === e.agent && t.kind === "take" && order(t, prior) > 0 && order(t, e) < 0);
      rows.push({ earlier: prior.t, t: e.t, agent: e.agent, clock: e.clock, place: e.place, label: e.label, priorAt: prior.clock,
        afterSec: e.t - prior.t, interveningPurchaseOrReceipt: added || taken });
    }
    previous.set(id, e);
  }
  return rows;
}

/** Screens to direct a reviewer, never thresholds for how quiet, sociable or successful a person ought to be. */
export function reviewOpportunities(trace: BehaviorTrace) {
  return { visibleText: visibleText(trace.speech, trace.blankOutputs), doors: doorObservation(trace), outsidePlans: outsidePlans(trace), conversationAfterMove: conversationAfterMove(trace),
    speechAfterRefusal: speechAfterRefusal(trace), pickupHistory: pickupHistory(trace), taskRepetition: taskRepetition(trace),
    proposedPickups: pickupContext(trace),
    taskQuestions: taskQuestions(trace), taskMentions: taskMentions(trace), planStarts: planStarts(trace),
    planCoverage: planCoverage(trace.speech.filter(s => s.kind === "say")), pickupRetries: pickupRetries(trace), interfaceSpeech: interfaceSpeech(trace), whereabouts: whereabouts(trace),
    textsAfterContact: textsAfterContact(trace), recurringQuestions: recurringQuestions(trace), repeatedPreparation: repeatedPreparation(trace) };
}
