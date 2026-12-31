import { CITY_UNIT, metersPerWorldUnit, sceneLayout, type Society } from "@noopolis/model";
import { metropolisScene, neighborhoodScene, streetOnMap, streetSceneModel } from "../../worlds/contract/index.ts";
import type { FrameAgent } from "./live-motion-types.ts";

export type EncounterRelation = "together" | "ahead" | "behind" | "passing";
export interface LiveNearby {
  id: string;
  where: "stairs" | "hallway" | "street";
  relation?: EncounterRelation | undefined;
  distanceM?: number | undefined;
}

type Point = readonly [number, number, number];
type SameBuilding = (a?: string, b?: string) => boolean;
type Places = Readonly<Record<string, unknown>>;
const COMPANION_M = 6.5, PASS_M = 4.5, VERTICAL_M = 2.6;

// The geographic projection fixes the distance between map coordinates.
// The two synthetic street layouts use their respective resident scales.
export function encounterMetersPerUnit(project: Society): number {
  if (streetOnMap(project)) return CITY_UNIT;
  const build = streetSceneModel(sceneLayout(project));
  if (build === neighborhoodScene) return metersPerWorldUnit(0.7);
  if (build === metropolisScene) return metersPerWorldUnit(1);
  return 1;
}

export function buildSameBuilding(project: Society, places?: Places): SameBuilding {
  const teams = new Map(project.teams.map(team => [team.id, team]));
  const anchor = (id: string) => project.liveSession?.anchors?.[id] ?? id;
  const door = (id: string) => (places?.[id] as { at?: number } | undefined)?.at;
  return (a, b) => {
    if (!a || !b) return false;
    if (anchor(a) === anchor(b) || (typeof door(a) === "number" && door(a) === door(b))) return true;
    const left = teams.get(a), right = teams.get(b);
    if (left?.mapBuilding !== undefined && left.mapBuilding === right?.mapBuilding) return true;
    if (left?.groupType !== "Household" || right?.groupType !== "Household") return false;
    const p = left.mapAt, q = right.mapAt;
    if (!p || !q) return false;
    const cos = Math.cos((p[0] + q[0]) * Math.PI / 360);
    return Math.hypot(p[0] - q[0], (p[1] - q[1]) * cos) * 111_320 <= 16;
  };
}

function buildHasHallway(project: Society, places?: Places): (id?: string) => boolean {
  const teams = new Map(project.teams.map(team => [team.id, team]));
  const shared = new Set(Object.keys(placeBuildings(project, places)));
  return (id) => Boolean(id && (shared.has(id) || teams.get(id)?.groupType === "Household"));
}

/** Maps co-located places (connected component under sameBuilding) to one canonical shared building key. */
export function placeBuildings(project: Society, places?: Places): Record<string, string> {
  const ids = Object.keys(places ?? {}).sort();
  if (ids.length < 2) return {};
  const same = buildSameBuilding(project, places), seen = new Set<string>(), out: Record<string, string> = {};
  for (const start of ids) {
    if (seen.has(start)) continue;
    const comp = [start];
    seen.add(start);
    for (let i = 0; i < comp.length; i++) {
      for (const next of ids) if (!seen.has(next) && same(comp[i]!, next)) { seen.add(next); comp.push(next); }
    }
    if (comp.length > 1) { const key = comp.sort()[0]!; for (const id of comp) out[id] = key; }
  }
  return out;
}

function walking(a: FrameAgent, sleeping: ReadonlySet<string>): boolean {
  return a.place === undefined && a.to !== undefined && !a.service && !a.vehicleId && !sleeping.has(a.id);
}

function position(a: FrameAgent): Point | undefined {
  const p = a.at;
  return p && p.length >= 3 ? [p[0]!, p[1]!, p[2]!] : undefined;
}

const delta = (a: Point, b: Point): Point => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function direction(before: Point | undefined, now: Point | undefined): Point {
  if (!before || !now) return [0, 0, 0];
  const [x, y, z] = delta(before, now), d = Math.hypot(x, y, z);
  return d > 0.05 ? [x / d, y / d, z / d] : [0, 0, 0];
}

interface Options {
  prevAt?: ReadonlyMap<string, Point>;
  unitsPerMeter?: number | undefined;
  hasHallway?: ((id?: string) => boolean) | undefined;
}

export function livePassingEncounters(
  agents: readonly FrameAgent[], sleepingIds: ReadonlySet<string>, sameBuilding: SameBuilding, options: Options = {},
): Map<string, LiveNearby[]> {
  const out = new Map<string, LiveNearby[]>();
  const units = options.unitsPerMeter ?? 1;
  if (!Number.isFinite(units) || units <= 0) throw Error("Invalid encounter scale");
  const add = (id: string, near: LiveNearby) => {
    const list = out.get(id) ?? [];
    list.push(near);
    out.set(id, list);
  };
  const moving = agents.filter(a => walking(a, sleepingIds)).map(agent => {
    const at = position(agent), progress = agent.progress ?? 0;
    const block = progress <= 0.28 ? agent.from : progress >= 0.72 ? agent.to : undefined;
    return { agent, at, progress, block, velocity: direction(options.prevAt?.get(agent.id), at) };
  });
  for (let i = 0; i < moving.length; i++) {
    const { agent: a, at: p, velocity: va, progress: pa, block } = moving[i]!;
    for (let j = i + 1; j < moving.length; j++) {
      const { agent: b, at: q, velocity: vb, progress: pb, block: other } = moving[j]!;
      const shared = Boolean(block && other && sameBuilding(block, other));
      const alignment = dot(va, vb);
      const opposite = (a.from === b.to && a.to === b.from) || alignment < -0.25;
      // A switchback can point companions in opposite directions for one frame.
      const sameWay = a.to === b.to || (!opposite && alignment > 0.25);
      if (!p || !q) {
        if (!shared && !(a.from && ((a.from === b.from && a.to === b.to && Math.abs(pa - pb) <= 0.14)
          || (a.from === b.to && a.to === b.from && Math.abs(pa + pb - 1) <= 0.14)))) continue;
        const where = shared ? "stairs" : "street";
        add(a.id, { id: b.id, where });
        add(b.id, { id: a.id, where });
        continue;
      }
      const gap = delta(p, q), dy = gap[1], horiz = Math.hypot(gap[0], gap[2]);
      const horizontalM = horiz / units, verticalM = Math.abs(dy) / units;
      if (verticalM > VERTICAL_M || horizontalM > (sameWay ? COMPANION_M : PASS_M)) continue;
      // The stair and hallway landmarks below are positions in the rendered scene.
      const avgY = (p[1] + q[1]) / 2;
      const indoor = shared && (!options.hasHallway || (options.hasHallway(block) && options.hasHallway(other)));
      const where = (shared && avgY > 0.75) || (avgY > 1 && horiz <= 5) ? "stairs" : indoor ? "hallway" : "street";
      const distanceM = Math.round(Math.hypot(horizontalM, verticalM) * 10) / 10;
      let relation: EncounterRelation = "passing";
      if (sameWay) {
        // Sharing a route says little about who is alongside whom. A step
        // of vertical separation matters on a staircase.
        const together = horizontalM <= 1.5 && (where !== "stairs" || verticalM < 0.2);
        const vertical = where === "stairs" && verticalM >= 0.2 && (va[1] + vb[1]) * dy;
        const lead = vertical || dot(va, gap) + dot(vb, gap) || pb - pa;
        if (together) relation = "together";
        else if (lead) relation = lead > 0 ? "ahead" : "behind";
      }
      const reverse = relation === "ahead" ? "behind" : relation === "behind" ? "ahead" : relation;
      add(a.id, { id: b.id, where, relation, distanceM });
      add(b.id, { id: a.id, where, relation: reverse, distanceM });
    }
  }
  return out;
}

export function createEncounterTracker(project: Society, unitsPerMeter = 1 / encounterMetersPerUnit(project), places?: Places) {
  const sameBuilding = buildSameBuilding(project, places);
  const hasHallway = buildHasHallway(project, places);
  let prevAt = new Map<string, Point>(), lastTick: number | undefined;
  return {
    detect(agents: readonly FrameAgent[], sleepingIds: ReadonlySet<string>, tick?: number) {
      if (tick !== undefined && lastTick !== undefined && tick < lastTick) prevAt.clear();
      const encounters = livePassingEncounters(agents, sleepingIds, sameBuilding, { prevAt, unitsPerMeter, hasHallway });
      lastTick = tick;
      prevAt = new Map();
      for (const agent of agents) {
        const at = position(agent);
        if (at && walking(agent, sleepingIds)) prevAt.set(agent.id, at);
      }
      return encounters;
    },
  };
}
