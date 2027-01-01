// What stands on the surveyed streets, in metres from the map's north-west corner: each object at its measured point,
// turned along the nearest kerb, and left out where a tree, a house or an object that matters more already stands.
import { lineIndex } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import { HUNG, SURVEY_OBJECTS, type SurveyObjectKind } from "../src/worlds/engines/street/layout/city-map-survey.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import type { AreaIndex } from "./city-map-bake-survey-geometry.ts";
import { packSigns, signsOf, unpackSigns } from "./city-map-bake-survey-signs.ts";

export interface Placed { kind: SurveyObjectKind; at: Point2; yaw: number; detail: number }
export interface ObjectSpot { at: Point2; room: number; of?: Placed }
export interface SurveyFeature { geometry: { type: string; coordinates: unknown }; properties: Record<string, unknown> }
export interface ObjectSource { layer: string; at: Point2; ring: Point2[]; properties: Record<string, unknown> }

// Half the room an object takes, in metres, and how far along itself it reaches both ways.
const ROOM: Record<SurveyObjectKind, readonly [radius: number, along: number]> = {
  bollard: [.09, 0], "bollard-chain": [.09, 0], mast: [.13, 0], signal: [.12, 0], sign: [.05, 0], column: [.72, 0], rack: [.06, .42],
  bench: [.32, .75], bin: [.24, 0], cabinet: [.24, .4], manhole: [0, 0], gully: [0, 0],
  "lamp-top": [.12, 0], "lamp-arm": [.13, 0], "lamp-side": [.12, 0], "lamp-double": [.13, 0], "lamp-wall": [0, 0], car: [0, 0], stop: [.2, 0], shelter: [.75, 1.6], glass: [.72, 0], name: [.05, 0], "cycle-field": [0, 0],
  table: [0, 0], menu: [0, 0], awning: [0, 0],
};
// What keeps its place when two stand in one spot, first to last.
const ORDER: readonly SurveyObjectKind[] = [
  "column", "lamp-arm", "lamp-double", "lamp-top", "lamp-side", "signal", "mast", "sign", "cabinet", "glass", "bench", "bin", "rack", "bollard", "bollard-chain",
];
const POLES: ReadonlySet<SurveyObjectKind> = new Set(["lamp-top", "lamp-arm", "lamp-side", "lamp-double", "signal", "mast"]);

const LAMPS: readonly [name: string, kind: SurveyObjectKind][] = [
  ["Doppelausleger", "lamp-double"], ["Zwillingsausleger", "lamp-double"], ["Dreifachausleger", "lamp-double"], ["Vierfachausleger", "lamp-double"],
  ["Lichtmast mit Auslegerleuchte", "lamp-arm"], ["Ansatzleuchte", "lamp-side"], ["Wandausleger", "lamp-wall"], ["Hängeleuchte", "lamp-side"],
  ["Aufsatzleuchte", "lamp-top"], ["Lichtmast mit Sonderform", "lamp-top"],
];

function longAxis(ring: readonly Point2[]): number {
  let best = 0, yaw = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length > best) [best, yaw] = [length, Math.atan2(b[1] - a[1], b[0] - a[0])];
  });
  return yaw;
}

export interface ObjectWorld {
  // Kerb lines with the pavement at their positive normal.
  kerbs: readonly (readonly Point2[])[];
  houses: AreaIndex<true>;
  trees: readonly Point2[];
  /** Whether a point lies on a carriageway. */
  driven: (at: Point2) => boolean;
  // The map's own furniture, for what the survey does not hold (parks and newer pieces).
  furniture: readonly { kind: string; at: Point2 }[];
}

/** The objects that stand clear, and how many of each kind were left out and why. */
export function placeObjects(sources: readonly ObjectSource[], world: ObjectWorld): { placed: Placed[]; left: Record<string, number> } {
  const along = lineIndex(world.kerbs, 10), left: Record<string, number> = {};
  const miss = (kind: string, why: string): void => { left[kind + " " + why] = (left[kind + " " + why] ?? 0) + 1; };
  // A kerb line has its pavement at its positive normal, which is the right of whoever drives along it.
  const heading = (at: Point2): number => {
    const hit = along.near(at, 25), line = hit && world.kerbs[hit.line]!;
    if (!hit || !line) return 0;
    const a = line[hit.segment]!, b = line[hit.segment + 1]!;
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  };
  const wanted: Placed[] = [], bows = new Spots();
  for (const { layer, at } of sources) if (layer === "bq_fahrradstaender") bows.add(at, "rack");
  for (const { layer, at, ring, properties } of sources) {
    const put = (kind: SurveyObjectKind, yaw: number, detail = 0): void => { wanted.push({ kind, at, yaw, detail }); };
    switch (layer) {
      case "av_poller": put(properties.pot === "4" ? "bollard-chain" : "bollard", heading(at)); break;
      case "as_mast": put("mast", heading(at)); break;
      case "at_mast_lsa": put("signal", heading(at)); break;
      case "ag_werbesaeule": put("column", 0); break;
      case "ah_abfallbehaelter_muellbox": put("bin", heading(at)); break;
      case "ar1_kabelkasten": put("cabinet", heading(at)); break;
      case "ar_kanaldeckel": put("manhole", heading(at)); break;
      case "ax_strassensinkkasten": put("gully", heading(at)); break;
      case "bq_fahrradstaender": put("rack", longAxis(ring)); break;
      case "racks": {
        // Bows the open map counts where the survey has none: a row along the kerb, each across it with a bicycle to either side.
        if (bows.within(at, 12, "rack")) { miss("map racks", "are in the survey"); break; }
        const row = heading(at), all = Math.min(12, Math.max(1, Math.round(Number(properties.places) / 2)));
        for (let k = 0; k < all; k++) {
          const d = (k - (all - 1) / 2) * 1.05;
          wanted.push({ kind: "rack", at: [at[0] + Math.cos(row) * d, at[1] + Math.sin(row) * d], yaw: row + Math.PI / 2, detail: 0 });
        }
        break;
      }
      case "glass": {
        // Berlin's containers stand in pairs along the kerb: white, brown and green glass.
        const row = heading(at), [c, d] = [Math.cos(row) * 1.45, Math.sin(row) * 1.45];
        for (const k of [0, 1, 2]) for (const side of [-.5, .5]) wanted.push({ kind: "glass", at: [at[0] + c * (k - 1) - d * side, at[1] + d * (k - 1) + c * side], yaw: row, detail: k });
        break;
      }
      case "bj_sitzbank": put("bench", longAxis(ring)); break;
      case "aa_verkehrszeichen": {
        const detail = signsOf(properties.vkz_zeiche);
        if (detail) put("sign", heading(at), detail);
        break;
      }
      case "beleuchtung": {
        const name = typeof properties.leuchtentyp === "string" ? properties.leuchtentyp : "", kind = LAMPS.find(([part]) => name.includes(part))?.[1];
        const turn = Number(properties.rotation) * Math.PI / 180;
        // The register turns an arm by compass, a pair of arms by the line they lie on.
        if (kind) put(kind, kind === "lamp-double" ? turn : turn - Math.PI / 2, name.startsWith("Gas") ? 1 : 0);
      }
    }
  }
  // A post measured on the carriageway belongs behind the kerb beside it, a bow so far that its bicycles do too.
  for (const item of wanted) {
    const [room] = ROOM[item.kind], hit = room && world.driven(item.at) ? along.near(item.at, 4.5) : undefined, line = hit && world.kerbs[hit.line]!;
    if (!room || !world.driven(item.at)) continue;
    const a = line?.[hit!.segment], b = line?.[hit!.segment + 1], length = a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
    const deep = item.kind === "rack" ? 1.05 : .55, back: Point2 | undefined = length ? [hit!.at[0] - (b![1] - a![1]) / length * deep, hit!.at[1] + (b![0] - a![0]) / length * deep] : undefined;
    if (back && !world.driven(back)) item.at = back;
    miss(item.kind, back && !world.driven(back) ? "moved off the road" : "stands on the road");
  }
  const own: Partial<Record<string, SurveyObjectKind>> = { bench: "bench", bin: "bin", "bike-rack": "rack", bollard: "bollard", lamp: "lamp-top" };
  const near = new Spots();
  for (const item of wanted) near.add(item.at, item.kind.startsWith("lamp") ? "lamp" : item.kind.startsWith("bollard") ? "bollard" : item.kind);
  const later: Placed[] = [];
  for (const { kind, at } of world.furniture) {
    const mine = own[kind];
    if (!mine) continue;
    const reach = kind === "lamp" ? 14 : kind === "bollard" ? 2.5 : 5;
    if (near.within(at, reach, kind === "lamp" ? "lamp" : mine)) miss("map " + kind, "is in the survey");
    else later.push({ kind: mine, at, yaw: heading(at) + (kind === "bench" ? Math.PI : 0), detail: 0 });
  }
  return { placed: standClear([...wanted, ...later], world, miss), left };
}

/** Round spots on the ground, found by place. */
export class Spots {
  private readonly cells = new Map<string, { at: Point2; tag: string; room: number }[]>();
  add(at: Point2, tag: string, room = 0): void {
    const key = Math.floor(at[0] / 4) + "," + Math.floor(at[1] / 4);
    this.cells.set(key, [...this.cells.get(key) ?? [], { at, tag, room }]);
  }
  find(at: Point2, reach: number, test: (gap: number, room: number, tag: string) => boolean): { at: Point2; tag: string } | undefined {
    for (let i = Math.floor((at[0] - reach) / 4); i <= Math.floor((at[0] + reach) / 4); i++)
      for (let j = Math.floor((at[1] - reach) / 4); j <= Math.floor((at[1] + reach) / 4); j++)
        for (const spot of this.cells.get(i + "," + j) ?? [])
          if (test(Math.hypot(spot.at[0] - at[0], spot.at[1] - at[1]), spot.room, spot.tag)) return spot;
    return undefined;
  }
  within(at: Point2, reach: number, tag: string): boolean {
    return !!this.find(at, reach, (gap, _room, own) => own === tag && gap <= reach);
  }
}

/** Eight points round a spot. */
export const ringRound = ([x, z]: Point2, room: number): Point2[] => Array.from({ length: 8 }, (_, k): Point2 => [x + Math.cos(k * Math.PI / 4) * room, z + Math.sin(k * Math.PI / 4) * room]);
/** Whether a round spot reaches into a house. */
export const touchesHouse = (houses: AreaIndex<true>, p: Point2, room: number): boolean => [p, ...ringRound(p, room)].some((q) => houses.at(q));

/** The round spots an object covers, in metres. */
export function footprintSpots(of: Placed): ObjectSpot[] {
  const { kind, at, yaw } = of;
  const [room, reach] = ROOM[kind];
  if (!room) return [];
  const steps = reach ? Math.ceil(reach / Math.max(room, .1)) : 0, spots: ObjectSpot[] = [];
  for (let k = -steps; k <= steps; k++) {
    const d = steps ? reach * k / steps : 0;
    spots.push({ at: [at[0] + Math.cos(yaw) * d, at[1] + Math.sin(yaw) * d], room, of });
  }
  return spots;
}

function standClear(wanted: readonly Placed[], world: ObjectWorld, miss: (kind: string, why: string) => void): Placed[] {
  const taken = new Spots(), placed: Placed[] = [];
  const hung = new Map<Point2, Placed>();
  for (const tree of world.trees) taken.add(tree, "tree", .22);
  const rank = (kind: SurveyObjectKind): number => ORDER.indexOf(kind);
  for (const item of [...wanted].sort((a, b) => rank(a.kind) - rank(b.kind))) {
    if (!ROOM[item.kind][0]) { placed.push(item); continue; }
    if (item.kind === "sign") {
      // A sign beside a lamp or mast hangs on it.
      const pole = taken.find(item.at, .7, (gap, _room, tag) => gap < .7 && tag === "pole");
      const other = pole && hung.get(pole.at);
      if (other) {
        // Two signs of one pole hang under one another, three at most.
        other.detail = HUNG + packSigns([...unpackSigns(other.detail - HUNG), ...unpackSigns(item.detail)]);
        continue;
      }
      if (pole) {
        const sign = { ...item, at: pole.at, detail: item.detail + HUNG };
        placed.push(sign);
        hung.set(pole.at, sign);
        continue;
      }
    }
    if (item.kind === "bin") {
      // The city hangs its bins on posts: one beside a post hangs on its pavement side.
      const post = taken.find(item.at, .9, (gap, _room, tag) => gap < .9 && (tag === "pole" || tag === "sign"));
      const bin: Point2 | undefined = post && [post.at[0] - Math.sin(item.yaw) * .27, post.at[1] + Math.cos(item.yaw) * .27];
      if (bin && (touchesHouse(world.houses, bin, .22) || taken.find(bin, 1, (gap, room, tag) => tag !== "pole" && tag !== "sign" && gap < room + .24))) { miss(item.kind, "has no room on its post"); continue; }
      if (bin) { placed.push({ ...item, at: bin, detail: 1 }); taken.add(bin, "bin", .21); continue; }
    }
    const spots = footprintSpots(item);
    if (spots.some(({ at, room }) => touchesHouse(world.houses, at, room))) { miss(item.kind, "in a house"); continue; }
    const hit = spots.map(({ at, room }) => taken.find(at, room + .75, (gap, other) => gap < room + other + .02)).find(Boolean);
    if (hit) { miss(item.kind, "on a " + hit.tag); continue; }
    for (const { at, room } of spots) taken.add(at, POLES.has(item.kind) ? "pole" : item.kind, room);
    placed.push(item);
  }
  return placed;
}

export const objectRow = ({ kind, yaw, detail }: Placed): [kind: number, yaw: number, detail: number] =>
  [SURVEY_OBJECTS.indexOf(kind), Math.round((yaw % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) * 1000), detail];
