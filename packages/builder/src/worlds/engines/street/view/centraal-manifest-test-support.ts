// Passenger manifest conservation at a transit station: every inbound rider must either exit via service.alighted or
// genuinely remain aboard and alight at a subsequent non-station stop on the same vehicle.
import assert from "node:assert/strict";

export interface ManifestBody {
  readonly id: string;
  readonly service?: string | undefined;
  readonly stop?: string | undefined;
  readonly passengers?: readonly string[] | undefined;
}

export interface ManifestEvent {
  readonly kind: string;
  readonly actor?: string | undefined;
  readonly payload?: { readonly body?: unknown; readonly stop?: unknown } | undefined;
}

export interface ManifestStep {
  readonly tick: number;
  readonly bodies?: readonly ManifestBody[] | undefined;
  readonly events: readonly ManifestEvent[];
}

export interface StationStopBalance {
  readonly tick: number;
  readonly body: string;
  readonly arrival: boolean;
  readonly arrive: number;
  readonly exits: number;
  readonly boards: number;
  readonly stayed: readonly string[];
  readonly missing: readonly string[];
  readonly extra: readonly string[];
}

export interface ThroughRiderOutcome {
  readonly tick: number;
  readonly body: string;
  readonly actor: string;
  readonly alightedAt?: { readonly tick: number; readonly stop: string } | undefined;
}

export interface ManifestBalanceReport {
  readonly stops: readonly StationStopBalance[];
  readonly unbalanced: readonly StationStopBalance[];
  readonly totalArrivals: number;
  readonly totalExits: number;
  readonly totalStayed: number;
  readonly throughRiders: readonly ThroughRiderOutcome[];
}

export function analyzeStationManifestBalance(
  steps: readonly ManifestStep[],
  stopId = "centraal-station",
  windowEndTick = Infinity,
): ManifestBalanceReport {
  const stops: StationStopBalance[] = [];
  const through = new Map<string, { tick: number; body: string; actor: string; alightedAt?: { tick: number; stop: string } }>();
  let prev = new Map<string, readonly string[]>();
  let stopped = new Set<string>();
  let totalArrivals = 0, totalExits = 0, totalStayed = 0;

  for (const step of steps) {
    const offByBody = new Map<string, string[]>();
    const onByBody = new Map<string, string[]>();
    for (const event of step.events) {
      const body = typeof event.payload?.body === "string" ? event.payload.body : undefined;
      const at = typeof event.payload?.stop === "string" ? event.payload.stop : undefined;
      if (!body || !event.actor) continue;
      if (event.kind === "service.alighted" && at && at !== stopId) {
        const key = `${body}|${event.actor}`;
        const rec = through.get(key);
        if (rec && !rec.alightedAt && step.tick > rec.tick) rec.alightedAt = { tick: step.tick, stop: at };
      }
      if (at !== stopId) continue;
      if (event.kind === "service.alighted") {
        const list = offByBody.get(body) ?? [];
        list.push(event.actor);
        offByBody.set(body, list);
      } else if (event.kind === "service.boarded") {
        const list = onByBody.get(body) ?? [];
        list.push(event.actor);
        onByBody.set(body, list);
      }
    }

    const curr = new Map<string, readonly string[]>();
    const nowStopped = new Set<string>();
    const active = new Set<string>([...offByBody.keys(), ...onByBody.keys()]);
    for (const body of step.bodies ?? []) {
      if (!body.service) continue;
      curr.set(body.id, body.passengers ?? []);
      if (body.stop === stopId) {
        nowStopped.add(body.id);
        active.add(body.id);
      }
    }

    if (step.tick > 0 && step.tick <= windowEndTick) {
      for (const id of active) {
        const arrival = nowStopped.has(id) && !stopped.has(id);
        const before = prev.get(id) ?? [];
        const after = curr.get(id) ?? [];
        const exits = offByBody.get(id) ?? [];
        const boards = onByBody.get(id) ?? [];
        const diff = new Map<string, number>();
        for (const actor of before) diff.set(actor, (diff.get(actor) ?? 0) + 1);
        for (const actor of boards) diff.set(actor, (diff.get(actor) ?? 0) + 1);
        for (const actor of after) diff.set(actor, (diff.get(actor) ?? 0) - 1);
        for (const actor of exits) diff.set(actor, (diff.get(actor) ?? 0) - 1);
        const missing = [...diff.entries()].filter(([, n]) => n > 0).map(([actor]) => actor);
        const extra = [...diff.entries()].filter(([, n]) => n < 0).map(([actor]) => actor);
        const exitSet = new Set(exits);
        const stayed = arrival ? before.filter((actor) => !exitSet.has(actor)) : [];
        if (arrival || exits.length || boards.length || missing.length || extra.length) {
          stops.push({ tick: step.tick, body: id, arrival, arrive: arrival ? before.length : 0, exits: exits.length, boards: boards.length, stayed, missing, extra });
        }
        if (arrival) {
          totalArrivals += before.length;
          totalExits += exits.length;
          totalStayed += stayed.length;
          for (const actor of stayed) through.set(`${id}|${actor}`, { tick: step.tick, body: id, actor });
        } else {
          totalExits += exits.length;
        }
      }
    }

    prev = curr;
    stopped = nowStopped;
  }

  return {
    stops,
    unbalanced: stops.filter((row) => row.missing.length > 0 || row.extra.length > 0),
    totalArrivals,
    totalExits,
    totalStayed,
    throughRiders: [...through.values()],
  };
}

export function assertStationManifestBalance(report: ManifestBalanceReport, label: string, verifyThroughBeforeTick = Infinity): void {
  assert.deepEqual(
    report.unbalanced.map((row) => `${row.body}@${row.tick} arrive=${row.arrive} exits=${row.exits} missing=${row.missing.length} extra=${row.extra.length}`),
    [],
    `${label}: inbound manifest + boardings must equal remaining + exits at every stop`,
  );
  assert.equal(
    report.totalArrivals,
    report.totalExits + report.totalStayed,
    `${label}: arrivals (${report.totalArrivals}) must equal exits (${report.totalExits}) + stayed (${report.totalStayed})`,
  );
  const railStayed = report.stops
    .filter((row) => row.arrival && (row.body.startsWith("line-ic-") || row.body.startsWith("line-sprinter-")))
    .filter((row) => row.stayed.length > 0);
  assert.deepEqual(
    railStayed.map((row) => `${row.body}@${row.tick}:${row.stayed.length}`),
    [],
    `${label}: terminating rail trains must discharge all inbound riders`,
  );
  const stranded = report.throughRiders.filter((rider) => rider.tick <= verifyThroughBeforeTick && !rider.alightedAt);
  assert.deepEqual(
    stranded.map((rider) => `${rider.body}@${rider.tick}:${rider.actor}`),
    [],
    `${label}: every through-rider staying aboard at the station must alight at a later stop`,
  );
}
