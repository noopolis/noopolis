import type { NearbyEncounter, WorldView } from "./society-bodies.ts";

/** The world's clock in seconds that only ever count up: the live clock when known, else tick duration or day/minute. */
export const clockSec = (view: Pick<WorldView, "simTimeSec" | "simSecondsPerTick" | "tick" | "day" | "minute">): number =>
  view.simTimeSec ?? (view.simSecondsPerTick && view.tick !== undefined ? view.tick * view.simSecondsPerTick : ((view.day ?? 0) * 1440 + view.minute) * 60);

export function walkingParty(view: WorldView, current: (id: string) => readonly NearbyEncounter[] | undefined) {
  const trips = new Map<string, { to: string; peers: readonly string[] }>();
  function walkWith(id: string, to: string, peers: readonly string[] = []) {
    trips.set(id, { to, peers });
  }
  function passingNear(id: string): readonly NearbyEncounter[] {
    const here = view.where(id);
    const near = [...(here.nearby ?? current(id) ?? [])];
    const trip = trips.get(id);
    if (!here.moving || !trip || here.to !== trip.to) return near;
    for (const peer of trip.peers) {
      const other = view.where(peer);
      if (!other.moving || other.to !== trip.to || other.riding || here.riding) continue;
      const index = near.findIndex(p => p.id === peer);
      if (index >= 0) {
        const entry = near[index]!;
        if (entry.relation === undefined && entry.distanceM === undefined) near[index] = { ...entry, relation: "together" };
        continue;
      }
      // Only fall back to the plan when the pair has no usable samples.
      // An empty live encounter list means the tracker saw them separate.
      if (!(here.nearby && other.nearby) && (here.progress === undefined || other.progress === undefined))
        near.push({ id: peer, where: "street", relation: "together" });
    }
    return near;
  }
  return { walkWith, passingNear };
}

export function staleSpeech(snap: { place?: string | undefined; simSec?: number | undefined } | undefined,
  view: WorldView, near: readonly NearbyEncounter[], id: string) {
  if (!snap || near.some(p => (p.distanceM ?? 0) <= 12 || p.relation === "together")) return undefined;
  if (!snap.place) return "You already walked past.";
  if (view.where(id).place !== snap.place) return "You already moved on.";
  if (view.simTimeSec !== undefined && snap.simSec !== undefined && view.simTimeSec - snap.simSec > 120) return "The moment passed.";
  return undefined;
}
