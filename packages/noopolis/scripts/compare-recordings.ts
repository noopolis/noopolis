// Compare sealed observations without copying dialogue, private inputs,
// arguments or observer identifiers into the result. Compare each person's
// sequence separately from global completion order.
import { isDeepStrictEqual } from "node:util";
import { digestOf } from "./decision-rating.ts";
import { objectRow } from "./recorded-endpoint.ts";
import { replaySource } from "./replay-check.ts";

type Row = Record<string, unknown>;
type Position = { event: number; tick: number };
type Indexed = { at: Position; row: Row; wake: string | null };

async function side(dir: string, ticks?: number) {
  const frames: string[] = [];
  const source = await replaySource(dir, ticks, line => frames.push(digestOf(line)));
  if (frames.length !== source.ticks) throw Error("Incomplete frame comparison.");
  return { source, frames };
}

function groups(events: readonly Row[], kind: "wake" | "verb") {
  const byPerson = new Map<string, Indexed[]>(), open = new Map<string, { tick: number; text: string | null }>();
  for (const [index, row] of events.entries()) {
    if (!["wake", "verb", "decided"].includes(String(row.kind))) continue;
    const { agent, tick } = row;
    if (typeof agent !== "string" || !agent.trim() || typeof tick !== "number" || !Number.isSafeInteger(tick))
      throw Error("Invalid event identifier at row " + (index + 1));
    if (row.kind === "decided") { open.delete(agent); continue; }
    const previous = open.get(agent);
    if (row.kind === "wake") open.set(agent, { tick,
      text: typeof row.text === "string" && row.text.trim() && previous?.tick !== tick ? row.text : null });
    if (row.kind !== kind) continue;
    const list = byPerson.get(agent) ?? [];
    list.push({ at: { event: index + 1, tick }, row, wake: previous?.tick === tick ? previous.text : null });
    byPerson.set(agent, list);
  }
  return byPerson;
}

function perPerson(a: readonly Row[], b: readonly Row[], kind: "wake" | "verb") {
  const left = groups(a, kind), right = groups(b, kind);
  const people = new Set([...left.keys(), ...right.keys()]);
  const fields = kind === "verb" ? ["tick", "verb", "params", "round", "ok"] : ["tick", "timing", "place", "room", "text"];
  const changes = [];
  for (const person of people) {
    const x = left.get(person) ?? [], y = right.get(person) ?? [];
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const p = x[i], q = y[i];
      const changed = p && q ? fields.filter(k => !isDeepStrictEqual(p.row[k], q.row[k])) : ["missing"];
      if (!changed.length) continue;
      changes.push({ tick: Math.min(p?.at.tick ?? Infinity, q?.at.tick ?? Infinity),
        left: p?.at ?? null, right: q?.at ?? null, fields: changed,
        ...(kind === "verb" && { sameWakeText: p?.wake != null && q?.wake != null ? p.wake === q.wake : null }) });
      break;
    }
  }
  changes.sort((p, q) => p.tick - q.tick);
  const coverage = (groups: Map<string, Indexed[]>) => {
    let rows = 0, incomplete = 0;
    for (const entries of groups.values()) for (const { row } of entries) {
      rows++;
      if (kind === "wake" ? typeof row.text !== "string" || !row.text.trim()
        : typeof row.verb !== "string" || !row.verb.trim() || !objectRow(row.params)
          || typeof row.ok !== "boolean" || typeof row.round !== "number" || !Number.isSafeInteger(row.round) || row.round < 1) incomplete++;
    }
    return { rows, incomplete };
  };
  return { people: people.size, left: coverage(left), right: coverage(right), changed: changes.length,
    first: changes[0] ?? null, changes };
}

export async function compareRecordings(left: string, right: string, ticks?: number) {
  if (ticks !== undefined && (!Number.isSafeInteger(ticks) || ticks <= 0)) throw Error("Expected a positive tick limit.");
  const a = await side(left, ticks), b = await side(right, ticks);
  const x = a.source, y = b.source;
  if (x.key !== y.key || x.step !== y.step || x.ticks !== y.ticks)
    throw Error("Different scene, settings, seed, model or time window.");
  const l = x.worldEvents, r = y.worldEvents;
  let common = 0;
  while (common < l.length && common < r.length && isDeepStrictEqual(l[common], r[common])) common++;
  const world = { common, left: l.length, right: r.length,
    nextLeftTick: l[common]?.tick ?? null, nextRightTick: r[common]?.tick ?? null };
  const different = a.frames.reduce((n, digest, i) => n + Number(digest !== b.frames[i]), 0);
  const frames = { common: different ? a.frames.findIndex((s, i) => s !== b.frames[i]) : x.ticks, different };
  return { ticks: x.ticks, step: x.step, complete: x.complete && y.complete,
    same: !different && common === l.length && common === r.length, world, frames,
    observations: perPerson(l, r, "wake"), actions: perPerson(l, r, "verb") };
}
