import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";

type Address = {
  to: string; heard: string | null; line: string; status: string;
  firstPrompt: boolean | null; presentedAfterSec: number | null; censored: boolean;
};
type At = { t: number; seq?: number };

/** Start from the logged interval, not an assumed default for every change of spot.
 * The voice, the arrival of words, the next opportunity to think, and a reply are
 * four different events. No reply is required. Lateness can have other causes. */
export function indoorWalks(trace: BehaviorTrace, directed: readonly Address[]) {
  const lines = new Map<string, SpeechEvent | null>();
  for (const s of trace.speech) if (s.kind === "say" && s.line) lines.set(s.line, lines.has(s.line) ? null : s);
  let intervals = 0;
  const contacts = [];
  const physical: { agent: string; place: string; earlier: number; entered: string; spot: string; travelSec: number;
    t: number; clock: string; kind: string; ok: boolean; proven: boolean }[] = [];
  for (const x of trace.state) {
    const travelSec = x.aisleSec ?? x.travelSec;
    if (x.kind !== "spot" || x.initial && !x.aisleTo || !travelSec || travelSec <= 0) continue;
    intervals++;
    const { agent } = x, reset = trace.sessionStarts?.find(n => n > (x.seq ?? 0));
    const left = x.aisleTo ? trace.state.find(e => e.agent === agent && (e.seq ?? 0) > (x.seq ?? 0)
      && ["arrive", "sleep", "wake-up", "go"].includes(e.kind))?.seq : undefined;
    const stop = Math.min(reset ?? Infinity, left ?? Infinity);
    const during = (e: At) => (stop === Infinity || (e.seq ?? Infinity) < stop) && e.t < x.t + travelSec && (e.t > x.t ||
      (e.t === x.t && e.seq !== undefined && x.seq !== undefined && e.seq > x.seq));
    const start = { agent, place: x.place, earlier: x.t, entered: x.clock, spot: x.aisleTo ?? x.spot, travelSec };
    const effects = new Set<string>();
    const add = (e: At & { clock: string }, kind: string, ok: boolean, proven: boolean) => {
      // A task or transfer and the corresponding tool result are one effect.
      const key = e.t + "/" + kind;
      if (ok && effects.has(key)) return;
      if (ok && proven) effects.add(key);
      physical.push({ ...start, t: e.t, clock: e.clock, kind, ok, proven });
    };
    // Movement is logged before its own successful go result. Count subsequent
    // changes of location by their effects, never by the return of that call.
    for (const e of trace.state) {
      if (e.agent !== agent || !during(e) || !["spot", "go", "sleep"].includes(e.kind)) continue;
      add(e, e.kind, true, e.kind !== "sleep");
    }
    for (const e of trace.tasks ?? []) {
      if (e.agent === agent && during(e) && e.kind === "start") add(e, "use", true, true);
    }
    for (const e of trace.transfers ?? []) {
      if (e.agent === agent && during(e)) add(e, e.kind === "leave-item" ? "hand" : e.kind, true, true);
    }
    for (const e of trace.action) {
      if (e.agent !== agent || !during(e) || !["take", "hand", "use", "go", "leave"].includes(e.verb)) continue;
      if (e.ok && (e.verb === "go" || e.verb === "leave")) continue;
      add(e, e.verb, e.ok, e.outcomeSource === "explicit");
    }
    for (const a of directed) {
      if (a.to !== agent || a.heard !== "clear") continue;
      const s = lines.get(a.line);
      if (!s || !during(s)) continue;
      const receipt = s.receipts?.[agent]?.receivedAfterSec;
      const heardSec = receipt === undefined ? null : s.t - x.t + receipt;
      const promptSec = a.presentedAfterSec === null ? null : s.t - x.t + a.presentedAfterSec;
      const prompt = promptSec === null ? undefined : trace.sense.find(w => w.agent === agent && w.t === x.t + promptSec && w.heardLines?.includes(a.line));
      contacts.push({ ...start, t: s.t, clock: s.clock, from: s.agent, line: a.line, status: a.status, censored: a.censored,
        heardSec, promptSec, firstPrompt: a.firstPrompt, signalLateSec: prompt?.timing?.source === "signal" ? prompt.timing.lateSec : null,
        afterHearingSec: heardSec === null || promptSec === null ? null : promptSec - heardSec });
    }
  }
  return { intervals, contacts, physical: physical.sort((a, b) => a.t - b.t) };
}
