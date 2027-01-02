import type { BehaviorTrace } from "@noopolis/model";

/** A short, actor-specific record before the first utterance. Restrict facts to
 * observed actions, stripping tool feedback, private messages and inferred motives. */
export function physicalHistory(trace: BehaviorTrace, speaker: string, before: number, beforeSeq?: number) {
  type Point = { agent: string; t: number; seq?: number };
  const rows: { t: number; seq: number; fact: string }[] = [];
  const note = (e: Point, fact: string) => {
    if (e.agent !== speaker || e.t > before || e.t < before - 120) return;
    if (e.t === before && (beforeSeq === undefined || e.seq === undefined || e.seq >= beforeSeq)) return;
    rows.push({ t: e.t, seq: e.seq ?? 0, fact: fact.replace(/\s+/gu, " ").trim().slice(0, 100) });
  };
  for (const e of trace.state) {
    if (e.initial || (e.kind === "arrive" && e.t === trace.startSec)) continue;
    if (e.kind === "spot" && (e.spot || e.room)) note(e, "moved to " + (e.spot || e.room));
    if (e.kind === "arrive" && e.place) note(e, "was at " + e.place);
    if (e.kind === "wake-up") note(e, "woke up");
  }
  for (const e of trace.tasks ?? []) note(e, (e.kind === "start" ? "started" : e.kind) + " “" + e.label + "”");
  for (const e of trace.transfers ?? []) {
    const verb = e.kind === "leave-item" ? "put down" : e.kind === "hand" ? "offered" : "took";
    note(e, verb + " " + e.item);
  }
  for (const e of trace.action) {
    if (e.ok && e.verb === "return-item") note(e, "returned " + e.item + " from the basket");
    if (e.ok && e.verb === "abandon-basket") note(e, "left the shopping basket");
    if (e.ok && e.verb === "pick") note(e, "put " + e.item + " into a shopping basket");
    if (e.ok && e.verb === "bank" && e.checkout) note(e, "paid for the shopping basket");
    if (e.ok || !["go", "hand", "take", "use"].includes(e.verb)) continue;
    if (e.verb === "go" && e.result.startsWith("The bathroom door is shut")) note(e, "found the bathroom door shut");
    else if (e.verb !== "go" && e.item) note(e, "could not " + e.verb + " " + e.item);
  }
  return rows.sort((a, b) => a.t - b.t || a.seq - b.seq).slice(-5).map(e => ({ secondsBefore: before - e.t, fact: e.fact }));
}

export function physicalLines(speaker: string, history: ReturnType<typeof physicalHistory>) {
  return history.map(e => `${e.secondsBefore}s before the prompt, ${speaker} ${e.fact}.`);
}
