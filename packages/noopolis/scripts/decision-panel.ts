import { isDeepStrictEqual } from "node:util";
import { randomInt } from "node:crypto";
import { buildBehaviorTrace, conversationEvidence } from "@noopolis/model";
import { objectRow, type Command } from "./recorded-endpoint.ts";
import type { Proposal, Reply } from "./decision-trial.ts";

export function describePeople(document: unknown) {
  const design = objectRow(document) && objectRow(document.society) ? document.society : document;
  const people: unknown[] = objectRow(design) && Array.isArray(design.people) ? design.people : [];
  const labels = new Map<string, string>();
  for (const person of people) if (objectRow(person) && typeof person.id === "string") {
    const role = typeof person.role === "string" ? person.role.replace(/\s+/gu, " ").trim() : "";
    labels.set(person.id, [person.id, typeof person.age === "number" ? person.age : "", role].filter(Boolean).join(", "));
  }
  return labels;
}

// Readers see the actor's local speech, physical choices, task transitions
// and verified incoming words. Never include a prompt or hidden half of a line.
export function decisionWindows(events: Record<string, unknown>[], ticks: number, step: number, labels: ReadonlyMap<string, string>) {
  const trace = buildBehaviorTrace({ worldEvents: events, durationSec: ticks * step, simSecondsPerTick: step });
  const { prompts } = conversationEvidence(trace);
  const speech = trace.speech.filter(s => s.kind === "say");
  const verbs = events.flatMap((e, i) => e.kind === "verb" ? [i + 1] : []);
  return (c: Command) => {
    const seq = verbs[c.index];
    const move = trace.action.find(a => a.seq === seq && a.agent === c.agent && a.outcomeSource === "explicit");
    if (!seq || !move) throw Error("No matching recorded action at command " + (c.index + 1));
    const wake = trace.sense.findLast(w => w.t === move.t && w.agent === c.agent && w.seq !== undefined && w.seq < seq);
    if (!wake?.seq) throw Error("No matching decision input at command " + (c.index + 1));
    const since = move.t - 90, history: { seq: number; text: string }[] = [];
    const remember = (e: { seq?: number | undefined; t: number; clock: string }, text: string) => {
      if (e.seq !== undefined && e.seq < seq && e.t >= since && e.t <= move.t) history.push({ seq: e.seq, text: e.clock + " " + text });
    };
    for (const p of prompts.rows) {
      if (p.agent !== c.agent || p.status !== "verified" || p.t < since || p.seq === undefined || p.seq > wake.seq) continue;
      const line = speech.find(s => s.line === p.line);
      if (!line || line.seq === undefined || line.seq >= p.seq || line.receipts?.[c.agent]?.invalid) continue;
      const band = line.heardBy?.[c.agent], receipt = line.receipts?.[c.agent];
      const words = band === "clear" ? line.text : band === "partial" ? receipt?.words : undefined;
      if (words) remember(p, "received " + (receipt?.as || "speaker") + " (" + line.clock + (band === "clear" ? "" : ", partial") + ") " + JSON.stringify(words));
    }
    // The effect of a verb (speech, task start or move) can precede its
    // command in log order. The decision input is the safe boundary.
    const presented = wake.seq;
    for (const s of speech) if (s.agent === c.agent && s.seq !== undefined && s.seq < presented) remember(s, "said" + (s.to ? " to " + s.to : "") + " " + JSON.stringify(s.text));
    for (const s of trace.tasks ?? []) if (s.agent === c.agent && s.seq < presented) remember(s, s.kind + " " + s.label);
    for (const a of trace.action) {
      if (!a.seq || a.agent !== c.agent || a.seq >= seq || a.t < since || a.outcomeSource !== "explicit") continue;
      const raw = events[a.seq - 1];
      if (raw?.kind !== "verb" || typeof raw.verb !== "string" || raw.verb === "say" || !objectRow(raw.params)) continue;
      const fields = Object.fromEntries(Object.entries(raw.params).filter(([k]) => ["to", "thing", "action", "item", "for", "from"].includes(k)));
      remember(a, (a.ok ? "" : "failed ") + raw.verb + (Object.keys(fields).length ? " " + JSON.stringify(fields) : ""));
    }
    const prior = speech.filter(s => s.agent === c.agent && s.t < move.t && s.t >= move.t - 300)
      .map(s => ({ start: s.t - move.t + c.tick * step, speaker: s.agent, room: s.room, text: s.text }));
    const where = [wake.place, wake.room].filter(Boolean).join(" ");
    const header = (labels.get(c.agent) ?? c.agent) + ". " + move.clock + " " + where;
    return { prior, context: [header, ...history.sort((a, b) => a.seq - b.seq).map(h => h.text)].join("\n") };
  };
}

export type DecisionPair = { command: number; group: string; context: string; baseline: Reply; alternative: Reply };

function render(choice: Proposal) {
  return choice.name + " " + JSON.stringify(Object.fromEntries(Object.entries(choice.arguments).sort(([a], [b]) => a.localeCompare(b))));
}

export function decisionPanel(input: DecisionPair[], random: (n: number) => number = n => randomInt(n)) {
  const ties: number[] = [], unusable: number[] = [], withheld: number[] = [];
  const rows: { command: number; group: string; context: string; baseline: string; alternative: string }[] = [];
  for (const { command, group, context, baseline, alternative } of input) {
    if (baseline.status !== "ok" || alternative.status !== "ok") { unusable.push(command); continue; }
    if (isDeepStrictEqual(baseline.choice, alternative.choice)) { ties.push(command); continue; }
    if ([baseline.choice, alternative.choice].some(c => c.name === "say" && c.arguments.on)) { withheld.push(command); continue; }
    rows.push({ command, group, context, baseline: render(baseline.choice), alternative: render(alternative.choice) });
  }
  for (let i = rows.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [rows[i], rows[j]] = [rows[j]!, rows[i]!];
  }
  const key = rows.map(r => ({ command: r.command, group: r.group, baselineFirst: random(2) === 0 }));
  function sheet(second: boolean) {
    return rows.map((r, i) => {
      const first = key[i]!.baselineFirst !== second;
      return "#" + (i + 1) + " " + r.context + "\nA " + (first ? r.baseline : r.alternative) + "\nB " + (first ? r.alternative : r.baseline);
    }).join("\n\n") + (rows.length ? "\n" : "");
  }
  return { key, ties, unusable, withheld, first: sheet(false), second: sheet(true) };
}
