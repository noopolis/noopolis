type Evidence = "rest" | "walk" | "up";
type Prior = { place: string; evidence: Evidence; seq: number; t: number };
export interface BedRise {
  agent: string; place: string; t: number; earlier: number; first: number | null; next: number;
  evidence: Evidence | "unknown";
}

/** Track actual uses in event order. A room assignment alone says nothing about posture.
 * A drawing, a conversation or the end of a timed rest need not take a person off the bed. */
export function trackBedRises() {
  const last = new Map<string, Prior>(), rows: BedRise[] = [];
  function visit(e: Readonly<Record<string, unknown>>, agent: string, place: string, seq: number, t: number, departed: boolean) {
    if (e.kind === "session") last.clear();
    if (!agent) return;
    const remember = (evidence: Evidence) => last.set(agent, { place, evidence, seq, t });
    if (departed || e.kind === "arrive" || e.kind === "sleep" || e.kind === "encounter") {
      last.delete(agent);
    } else if (e.kind === "spot") {
      last.delete(agent);
      if ((e.spot ?? e.room) === "bedroom") {
        if (e.onBed === true) remember("rest");
        else if (typeof e.durationSec === "number" && e.durationSec > 0) remember("walk");
      }
    } else if (e.kind === "wake-up") {
      remember("rest");
    } else if (e.kind === "used" && e.thing === "bed" && e.ok !== false) {
      if (e.action === "lie down") remember("rest");
      if (e.action === "get up") {
        const prev = last.get(agent);
        const source = place && prev?.place === place ? prev : undefined;
        rows.push({ agent, place, t, next: seq, earlier: source?.t ?? t, first: source?.seq ?? null, evidence: source?.evidence ?? "unknown" });
        remember("up");
      }
    }
  }
  return { rows, visit };
}

export function bedRises(rows: BedRise[] = []) {
  const count = (evidence: BedRise["evidence"]) => rows.filter(r => r.evidence === evidence).length;
  return { rows, summary: { total: rows.length, afterRest: count("rest"), afterWalk: count("walk"), alreadyUp: count("up"), unknown: count("unknown") } };
}
