import { memberTask, seededDraw, type PopulationDay } from "@noopolis/model";
import type { CrowdPlaceArea } from "./street-crowd-index.ts";
import { pointInRing } from "./city-map-plane.ts";

type Visit = { start: number; phase: number; heading: number; activity: string; turn: number };
const visits = new WeakMap<PopulationDay, Map<string, Visit>>();

// A visitor changes activity once per five seconds, staggered by their own clock.
export function squareVisit(day: PopulationDay, id: string, minute: number) {
  let guests = visits.get(day);
  if (!guests) visits.set(day, guests = new Map());
  let visit = guests.get(id);
  const seed = day.clock?.seed ?? "";
  const start = visit?.start ?? seededDraw(seed, id) * 4;
  const turn = Math.floor(minute * 12 + start);
  if (visit?.turn === turn) return visit;
  const { activity, phase } = memberTask(day, id, minute);
  const heading = visit?.heading ?? seededDraw(seed, id + ":head") * Math.PI * 2;
  guests.set(id, visit = { start, phase, heading, activity, turn });
  return visit;
}

type BlockFn = ((x: number, z: number) => boolean) | undefined;
type RingCache = { seed: string; park: boolean; blocked: BlockFn; wallBlocked: BlockFn; spots: readonly { x: number; z: number }[] };
const ringSpotCache = new WeakMap<CrowdPlaceArea, RingCache>();

export function ringCandidates(area: CrowdPlaceArea, seed: string, park: boolean, blocked: BlockFn, wallBlocked: BlockFn): readonly { x: number; z: number }[] {
  const hit = ringSpotCache.get(area);
  if (hit && hit.seed === seed && hit.park === park && hit.blocked === blocked && hit.wallBlocked === wallBlocked) return hit.spots;
  const ring = area.ring!, pitch = 1.6;
  const cols = Math.max(1, Math.floor((2 * area.halfW) / pitch)), rows = Math.max(1, Math.floor((2 * area.halfD) / pitch));
  const raw: { x: number; z: number; rank: number }[] = [];
  for (let slot = 0; slot < cols * rows; slot++) {
    const jx = (seededDraw(seed, `${area.id}:jx:${slot}`) - 0.5) * pitch * 0.7;
    const jz = (seededDraw(seed, `${area.id}:jz:${slot}`) - 0.5) * pitch * 0.7;
    const x = area.x + ((slot % cols) - (cols - 1) / 2) * pitch + jx, z = area.z + (Math.floor(slot / cols) - (rows - 1) / 2) * pitch + jz;
    if (!pointInRing([x, z], ring) || area.obstructed?.(x, z) || (park && blocked?.(x, z)) || wallBlocked?.(x, z)) continue;
    raw.push({ x, z, rank: seededDraw(seed, `${area.id}:rank:${slot}`) });
  }
  raw.sort((a, b) => a.rank - b.rank);
  const spots = raw.map(({ x, z }) => ({ x, z }));
  ringSpotCache.set(area, { seed, park, blocked, wallBlocked, spots });
  return spots;
}
