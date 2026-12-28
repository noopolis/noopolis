// Live 3D proximity encounter detector for the browser mind bridge: catches neighbors crossing paths on
// shared apartment stairs, building hallways, or sidewalks using real 3D coordinates (with route fallback).
import type { Society } from "@noopolis/model";
import type { FrameAgent } from "../../simulation/live/index.ts";

export interface LiveNearby { id: string; where: "stairs" | "hallway" | "street" }

const PASS_HORIZ_M = 4.5;
const PASS_VERT_M = 2.4;
const BUILDING_RADIUS_M = 16;

function flatDistanceM(a: readonly [number, number], b: readonly [number, number]): number {
  const lat = ((a[0] + b[0]) / 2) * (Math.PI / 180);
  const dy = (b[0] - a[0]) * 111_320;
  const dx = (b[1] - a[1]) * 111_320 * Math.cos(lat);
  return Math.hypot(dx, dy);
}

/** Builds a pure same-building predicate from teams whose map coordinates share one apartment block. */
export function buildSameBuilding(project: Society): (a: string | undefined, b: string | undefined) => boolean {
  const coords = new Map<string, readonly [number, number]>();
  for (const team of project.teams) {
    if (team.groupType === "Household" && Array.isArray(team.mapAt) && team.mapAt.length >= 2) {
      coords.set(team.id, [team.mapAt[0]!, team.mapAt[1]!]);
    }
  }
  return (a, b) => {
    if (!a || !b) return false;
    if (a === b) return true;
    const ca = coords.get(a), cb = coords.get(b);
    return Boolean(ca && cb && flatDistanceM(ca, cb) <= BUILDING_RADIUS_M);
  };
}

/** Finds awake agents currently crossing paths on stairs, hallways, or sidewalks in the live frame. */
export function livePassingEncounters(
  agents: readonly FrameAgent[],
  sleepingIds: ReadonlySet<string>,
  sameBuilding: (a: string | undefined, b: string | undefined) => boolean,
): Map<string, LiveNearby[]> {
  const out = new Map<string, LiveNearby[]>();
  const add = (a: string, b: string, where: LiveNearby["where"]): void => {
    const list = out.get(a) ?? [];
    if (!list.some((entry) => entry.id === b)) list.push({ id: b, where });
    out.set(a, list);
  };
  const moving = agents.filter((agent) => agent.place === undefined && agent.to !== undefined && !agent.service && !agent.vehicleId && !sleepingIds.has(agent.id));
  for (let i = 0; i < moving.length; i += 1) {
    const a = moving[i]!;
    const pa = a.progress ?? 0;
    for (let j = i + 1; j < moving.length; j += 1) {
      const b = moving[j]!;
      const pb = b.progress ?? 0;
      const aEgress = pa <= 0.28, aIngress = pa >= 0.72;
      const bEgress = pb <= 0.28, bIngress = pb >= 0.72;
      const sharedBlock = (aEgress && bEgress && sameBuilding(a.from, b.from))
        || (aIngress && bIngress && sameBuilding(a.to, b.to))
        || (aEgress && bIngress && sameBuilding(a.from, b.to))
        || (aIngress && bEgress && sameBuilding(a.to, b.from));

      if (a.at && a.at.length >= 3 && b.at && b.at.length >= 3) {
        const horiz = Math.hypot((a.at[0] ?? 0) - (b.at[0] ?? 0), (a.at[2] ?? 0) - (b.at[2] ?? 0));
        const vert = Math.abs((a.at[1] ?? 0) - (b.at[1] ?? 0));
        if (horiz <= PASS_HORIZ_M && vert <= PASS_VERT_M) {
          const avgY = ((a.at[1] ?? 0) + (b.at[1] ?? 0)) / 2;
          const where: LiveNearby["where"] = sharedBlock ? (avgY > 1.2 ? "stairs" : "hallway") : "street";
          add(a.id, b.id, where);
          add(b.id, a.id, where);
        }
        continue;
      }

      if (sharedBlock) {
        add(a.id, b.id, "stairs");
        add(b.id, a.id, "stairs");
      } else if (a.from && a.to && ((a.from === b.from && a.to === b.to && Math.abs(pa - pb) <= 0.14)
        || (a.from === b.to && a.to === b.from && Math.abs(pa + pb - 1) <= 0.14))) {
        add(a.id, b.id, "street");
        add(b.id, a.id, "street");
      }
    }
  }
  return out;
}
