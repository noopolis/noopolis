import { roomVisibility } from "./room-visibility.ts";
import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan, StateEvent } from "./behavior-types.ts";

/** Reconstruct an exchange of occupants at a room boundary. A frame is sampled
 * after both moves. Only the event order can distinguish a brief shared room
 * from one resident arriving after the other has gone. Neither proves attention. */
export function roomCrossings(trace: BehaviorTrace) {
  const step = trace.simSecondsPerTick, start = traceStart(trace);
  type Move = { row: StateEvent; seq: number; from: string };
  const moves = new Map<number, Move[]>();
  let trackedMoves = 0;
  if (step && trace.body) {
    const spots = new Map<string, StateEvent[]>();
    for (const s of trace.state) {
      if (s.kind !== "spot" || s.initial || s.seq === undefined) continue;
      const key = s.agent + "/" + s.t;
      const at = spots.get(key) ?? [];
      at.push(s);
      spots.set(key, at);
    }
    const last = new Map<string, BodySpan>();
    for (const b of [...trace.body.spans].sort((a, b) => a.begin - b.begin)) {
      const old = last.get(b.agent);
      last.set(b.agent, b);
      if (!old || old.end !== b.begin || old.sleeping || b.sleeping || !old.place || old.place !== b.place
        || !b.room || !old.room || old.room === b.room || b.room === "outside" || old.room === "outside") continue;
      const rows = spots.get(b.agent + "/" + (start + b.begin * step));
      const row = rows?.length === 1 ? rows[0] : undefined;
      if (row?.seq === undefined || row.place !== b.place || row.room !== b.room) continue;
      const at = moves.get(row.t) ?? [];
      at.push({ row, seq: row.seq, from: old.room });
      moves.set(row.t, at);
      trackedMoves++;
    }
  }
  const crossings = [];
  for (const at of moves.values()) for (const arrived of at) for (const left of at) {
    const a = arrived.row, b = left.row;
    if (a.agent === b.agent || a.place !== b.place || a.room !== left.from || arrived.seq === left.seq) continue;
    // In a direct swap count only the shared room, once.
    if (arrived.from === b.room && arrived.seq > left.seq) continue;
    const before = Math.min(arrived.seq, left.seq);
    const prompted = (m: typeof arrived) => trace.sense.some(w => w.t === a.t && w.agent === m.row.agent
      && w.seq !== undefined && w.seq < before && w.place === a.place && w.room === m.from);
    const next = trace.sense.find(w => w.agent === b.agent && w.seq !== undefined && w.seq > left.seq);
    const seen = a.sight?.by.includes(b.agent) ?? null;
    const shown = a.sight && next?.promptRecorded && next.sightIds
      ? next.sightIds.includes(a.sight.id) && next.text.includes(a.sight.note) : null;
    crossings.push({ t: a.t, clock: a.clock, agent: b.agent, entrant: a.agent, place: a.place, room: a.room,
      arrivalFirst: arrived.seq < left.seq, bothPromptedBefore: prompted(arrived) && prompted(left), seen, shown,
      nextPromptSec: next ? next.t - a.t : null });
  }
  return { visibility: roomVisibility(trace), trackedMoves, crossings };
}

export function entrySight(value: unknown): Pick<StateEvent, "sight"> {
  if (!value || typeof value !== "object" || !("id" in value) || !("by" in value) || !("note" in value)) return {};
  const { id, by, note } = value;
  if (typeof id !== "string" || !id || typeof note !== "string" || !note || !Array.isArray(by)
    || !by.every((agent): agent is string => typeof agent === "string" && agent.length > 0)) return {};
  return { sight: { id, by, note } };
}
