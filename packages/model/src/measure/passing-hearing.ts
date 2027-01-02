import { bandOf, isVolume, reachOf } from "../bundles/hearing.ts";
import type { BehaviorTrace, BodyRecord, PassingDistance } from "./behavior-types.ts";

type Raw = Record<string, unknown>;
type Window = { line: string; speaker: string; tick: number; duration: number; listeners: Set<string> };
const obj = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);
const key = (line: string, speaker: string, listener: string) => JSON.stringify([line, speaker, listener]);

export function walkingPoint(a: Raw): [number, number, number] | undefined {
  if (!Array.isArray(a.at) || a.place || !a.to || a.sleeping || a.service || a.vehicleId) return;
  const [x, y, z] = a.at as unknown[];
  if (typeof x === "number" && typeof y === "number" && typeof z === "number"
    && [x, y, z].every(Number.isFinite)) return [x, y, z];
}

/** Save only pair distances during a recorded passing line. Older recordings
 * use the unit scale the listeners were given at the time. */
export function passingSampler(events: readonly Raw[], step: number, body: BodyRecord) {
  if (!(step > 0) || !Number.isFinite(step)) return;
  const lines = new Map<string, Window>(), ids = new Set<string>();
  for (const e of events) {
    if (e.kind !== "say" || typeof e.line !== "string" || !e.line) continue;
    if (ids.has(e.line)) { lines.delete(e.line); continue; }
    ids.add(e.line);
    if (typeof e.place === "string" && e.place.startsWith("passing:") && typeof e.agent === "string"
      && typeof e.tick === "number" && Number.isSafeInteger(e.tick) && typeof e.estimatedSpeechSec === "number"
      && e.estimatedSpeechSec > 0 && Number.isFinite(e.estimatedSpeechSec)) lines.set(e.line, {
      line: e.line, speaker: e.agent, tick: e.tick, duration: e.estimatedSpeechSec, listeners: new Set(),
    });
  }
  if (!lines.size) return;
  for (const e of events) if (e.kind === "heard" && typeof e.line === "string" && typeof e.agent === "string")
    lines.get(e.line)?.listeners.add(e.agent);
  const waiting = [...lines.values()].filter(w => w.listeners.size).sort((a, b) => b.tick - a.tick);
  const active = new Set<Window>();
  return (tick: number, agents: unknown[], scale: number) => {
    while (waiting.length && (waiting.at(-1)?.tick ?? Infinity) <= tick) {
      const w = waiting.pop();
      if (w) active.add(w);
    }
    if (!active.size) return;
    const points = new Map(agents.flatMap(a => obj(a) && typeof a.id === "string" ? [[a.id, walkingPoint(a)] as const] : []));
    for (const w of active) {
      const since = (tick - w.tick) * step;
      if (since >= w.duration) { active.delete(w); continue; }
      const a = points.get(w.speaker);
      if (!a) continue;
      for (const listener of w.listeners) {
        const b = points.get(listener);
        if (!b) continue;
        const horizontal = Math.hypot(a[0] - b[0], a[2] - b[2]) * scale, vertical = Math.abs(a[1] - b[1]) * scale;
        const metres = Math.round(Math.hypot(horizontal, vertical) * 10) / 10;
        (body.passingDistances ??= []).push({ line: w.line, speaker: w.speaker, listener, since, horizontal, vertical, metres });
      }
    }
  };
}

export const outsideEncounter = (horizontal: number, vertical: number) => vertical > 2.6 || horizontal > 6.5;

// Independent review for a normal human listener. Use the widest walking
// encounter and the same near-spot convention as speech at onset. A voice
// comparison alone cannot identify hearing ability, attention or a reply.
function outside(d: PassingDistance, volume: string) {
  if (outsideEncounter(d.horizontal, d.vertical)) return "outside encounter";
  if (isVolume(volume) && bandOf(d.metres <= 3.5 ? 1 : d.metres, reachOf(volume, 1, 0.85)) !== "clear")
    return "outside clear speech";
  return;
}

export function passingHearing(trace: BehaviorTrace) {
  const samples = new Map<string, PassingDistance[]>();
  for (const p of trace.body?.passingDistances ?? []) {
    const k = key(p.line, p.speaker, p.listener);
    const list = samples.get(k) ?? [];
    list.push(p);
    samples.set(k, list);
  }
  const step = trace.simSecondsPerTick;
  const rows = [];
  for (const s of trace.speech) {
    if (s.kind !== "say" || !s.line || !s.place.startsWith("passing:")) continue;
    for (const [listener, band] of Object.entries(s.heardBy ?? {})) {
      const duration = s.estimatedSpeechSec, r = s.receipts?.[listener];
      const end = r?.interruptedAfterSec ?? duration;
      const data = samples.get(key(s.line, s.agent, listener))?.filter(p => end !== undefined && p.since < end) ?? [];
      const full = step && end && data.length === Math.ceil(end / step) && data.every((p, i) => p.since === i * step);
      const issue = band === "clear" && isVolume(s.volume) ? data.find(p => outside(p, s.volume)) : undefined;
      const reason = issue && outside(issue, s.volume);
      const status = band !== "clear" ? band : reason ?? (!full || !isVolume(s.volume) ? "unknown" : "within range");
      rows.push({ agent: s.agent, listener, line: s.line, clock: s.clock, earlier: s.t, t: s.t + (issue?.since ?? end ?? 0),
        band, status, samples: data.length, complete: !!full, startM: data.find(p => p.since === 0)?.metres ?? null,
        firstOutsideM: issue?.metres ?? null, outsideAfterSec: issue?.since ?? null, receivedAfterSec: r?.receivedAfterSec ?? null });
    }
  }
  const clear = rows.filter(r => r.band === "clear");
  return { rows, clear: clear.length, complete: clear.filter(r => r.complete).length,
    review: clear.filter(r => r.outsideAfterSec !== null) };
}
