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
  const contacts = [], physical = [];
  for (const x of trace.state) {
    if (x.kind !== "spot" || x.initial || !x.travelSec || x.travelSec <= 0) continue;
    intervals++;
    const { agent, travelSec } = x;
    const during = (e: At) => e.t < x.t + travelSec && (e.t > x.t ||
      (e.t === x.t && e.seq !== undefined && x.seq !== undefined && e.seq > x.seq));
    const start = { agent, earlier: x.t, entered: x.clock, spot: x.spot, travelSec };
    // Movement is logged before its own successful go result. Count subsequent
    // changes of location by their effects, never by the return of that call.
    for (const e of trace.state) {
      if (e.agent !== agent || !during(e) || !["spot", "go", "sleep"].includes(e.kind)) continue;
      physical.push({ ...start, t: e.t, clock: e.clock, kind: e.kind, ok: true });
    }
    for (const e of trace.action) {
      if (e.agent !== agent || !during(e) || !["take", "hand", "use", "go", "leave"].includes(e.verb)) continue;
      if (e.ok && (e.verb === "go" || e.verb === "leave")) continue;
      physical.push({ ...start, t: e.t, clock: e.clock, kind: e.verb, ok: e.ok });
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
