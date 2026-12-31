type Event = Readonly<Record<string, unknown>>;
export interface TripRow {
  agent: string; mode: "go" | "board"; redirect: boolean;
  first: number; next: number | null; status: "accepted" | "rejected" | "unknown";
  earlier: number; t: number;
  namedWith?: string[];
}

/** A tool can request a trip before two people have agreed to travel.
 * Index only trips actually submitted to the world. Missing, ambiguous or
 * out-of-order results cannot establish that a person started walking. */
export function tripIndex(events: readonly Event[]) {
  type Entry = { seq: number; event: Event };
  const byId = new Map<string, { requests: Entry[]; results: Entry[] }>();
  const times = new Map<number, TripRow>(), departures = new Map<number, string>();
  const rows: TripRow[] = [];
  let session = 0;
  for (const [i, e] of events.entries()) {
    if (e.kind === "session") session++;
    if (e.kind !== "trip-request" && e.kind !== "trip-result") continue;
    if (typeof e.actId !== "string" || !e.actId || typeof e.agent !== "string" || !e.agent) continue;
    const key = JSON.stringify([session, e.agent, e.actId]);
    const group = byId.get(key) ?? { requests: [], results: [] };
    const entry = { seq: i + 1, event: e };
    if (e.kind === "trip-request") group.requests.push(entry);
    else group.results.push(entry);
    byId.set(key, group);
  }
  for (const { requests, results } of byId.values()) {
    for (const { seq, event } of requests) {
      const { agent, mode, tick, to } = event;
      if (typeof agent !== "string" || (mode !== "go" && mode !== "board")) continue;
      const row: TripRow = { agent, mode, redirect: mode === "go" && event.replan === true, first: seq, next: null,
        status: "unknown", earlier: 0, t: 0 };
      if (mode === "go" && Array.isArray(event.with)) {
        const names = [...new Set(event.with.filter((id): id is string => typeof id === "string" && !!id && id !== agent))];
        if (names.length) row.namedWith = names;
      }
      rows.push(row);
      times.set(seq, row);
      const [reply] = results;
      if (requests.length !== 1 || results.length !== 1 || !reply || reply.seq <= seq || typeof tick !== "number" ||
        !Number.isSafeInteger(tick) || tick < 0 || typeof reply.event.tick !== "number" || !Number.isSafeInteger(reply.event.tick) ||
        reply.event.tick < tick || typeof reply.event.accepted !== "boolean" ||
        (mode === "go" ? typeof to !== "string" || !to : typeof event.line !== "string" || !event.line)) continue;
      row.next = reply.seq;
      row.status = reply.event.accepted ? "accepted" : "rejected";
      times.set(reply.seq, row);
      if (row.status === "accepted" && mode === "go" && typeof to === "string") departures.set(reply.seq, to);
    }
  }
  function visit(seq: number, seconds: number) {
    const trip = times.get(seq);
    if (trip) {
      if (trip.first === seq) trip.earlier = seconds;
      trip.t = seconds;
    }
    return departures.get(seq);
  }
  return { rows, visit };
}

export function tripResults(rows: TripRow[] = []) {
  const accepted = rows.filter(r => r.status === "accepted").length;
  const rejected = rows.filter(r => r.status === "rejected");
  return { rows, summary: { submitted: rows.length, accepted, rejected: rejected.length,
    rejectedRedirects: rejected.filter(r => r.redirect).length, unknown: rows.length - accepted - rejected.length } };
}
