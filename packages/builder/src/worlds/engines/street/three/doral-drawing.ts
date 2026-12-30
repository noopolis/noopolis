// All that draws the real Doral and nothing else: its houses and drives in the tiles, American road paint, lawns, night
// light and the scene of finished models. In a chunk of its own that only this city asks for (doral-parts.ts).
import { loadDoralScene } from "../../../shared/three/index.ts";
import type { MapBuilding, MapWay } from "../layout/city-map-data.ts";
import { WAY_CYCLE_LANE, WAY_ONEWAY } from "../layout/city-map-format.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import type { Rgb } from "./city-backdrop-sink.ts";
import { VILLAS, villaFinish, villaPoint } from "./doral-villas.ts";
import { lagoonRoad } from "./doral-lagoon.ts";
import { drawDoralDetail } from "./city-doral-detail.ts";
import { doralLawnGround } from "./city-doral-lawn.ts";
import { doralHall, type HallPeople } from "./doral-hall-people.ts";

/** Pixels a unit from which its near tiles draw. */
const DETAIL_FROM = 1.5;
const YELLOW: Rgb = [.89, .71, .21];

/** Half the width of a road: Florida's lanes are 3.6 m. Undefined for what is as wide as anywhere. */
function halfWidth(way: MapWay): number | undefined {
  const { kind, flags } = way, oneway = !!(flags & WAY_ONEWAY);
  if (way.width || way.bridge || flags & WAY_CYCLE_LANE) return undefined;
  const lanes = way.lanes ?? (kind === "main" || kind === "busway" && !oneway ? 2 : 1);
  if (kind === "main" || kind === "busway") return Math.min(9, lanes * 1.5) / 2;
  return kind === "street" ? (oneway ? 1.7 : 2.5) / 2 : kind === "service" ? .75 : undefined;
}

interface Lanes { readonly half: number; readonly cycle: number; readonly lanes: number; readonly oneway: boolean }
/** Edge lines, a double yellow line between the directions and dashes between the lanes of one. */
function markings(way: MapWay, { half, cycle, lanes, oneway }: Lanes, line: (offset: number, colour: Rgb | undefined, dash: number) => void): void {
  if (way.kind !== "main" && way.kind !== "busway" && way.kind !== "street") return;
  if (half > 1 && !cycle) for (const side of [1, -1]) line(side * (half - .14), undefined, 0);
  const inner = half - cycle;
  if (!oneway && lanes >= 2) {
    for (const side of [-.055, .055]) line(side, YELLOW, 0);
    const each = Math.floor(lanes / 2);
    for (let k = 1; k < each; k++) for (const side of [-1, 1]) line(side * inner * k / each, undefined, 1.3);
  } else for (let lane = 1; lane < lanes; lane++) line(-inner + 2 * inner * lane / lanes, undefined, 1.3);
}

/** The lamps on the clubhouse, the porch, the fountain, the pool and the ballroom: x, z, reach and strength. */
const GLOWS: readonly (readonly [number, number, number, number])[] = [
  [-162, -12, 4.2, 132], [-152, -13.5, 3.2, 88], [-180, -7, 4.5, 100],
  [-194, -14, 3.5, 110], [-186, -24, 3.5, 85], [-174, 4, 3.5, 85],
  [-142, 16, 3.5, 78], [-130, 26, 3.5, 78], [-120, 18, 3.0, 72],
  [-158, 102, 5.5, 95], [-158, 92, 3.5, 95], [-226, 101, 4.5, 78],
  [-98, 44, 2.5, 65], [-81, 74, 2.5, 65], [-227, -37, 3.0, 75],
];

const away = (at: readonly [number, number], b: StreetBuilding): number => Math.hypot(at[0] - b.anchor[0]!, at[1] - b.anchor[2]!);
/** The vertices of each venue in the scene's own mesh, by the map building it stands for. */
const venueSpans = (venues: ReadonlyMap<string, StreetBuilding>, taken: readonly MapBuilding[]): ReadonlyMap<number, readonly [number, number]> =>
  new Map([...venues.values()].filter((b) => b.kind !== "park" && b.shell.end > b.shell.first).flatMap((b) => {
    const own = taken.reduce<MapBuilding | undefined>((best, m) => !best || away(m.centre, b) < away(best.centre, b) ? m : best, undefined);
    return own ? [[own.index, [b.shell.first, b.shell.end]] as const] : [];
  }));

export async function doralParts() {
  const { DoralScene, hallSpot, foyerSpot } = await loadDoralScene();
  const seated = doralHall(hallSpot);
  const visitors = [
    [-2.84, -9.4, 18, "delegate-4"], [-1.72, -9.13, 184, "security-4"], [3.65, -8.67, -130, "jacket-dark"],
  ] as const;
  function hall(...args: Parameters<typeof seated>): HallPeople | undefined {
    const centre = foyerSpot(args[0]);
    if (!centre) return seated(...args);
    const unit = 1 / 2.4;
    return { agents: new Set<string>(), figures: visitors.map(([x, z, angle, suit], i) => ({
      id: "foyer." + i, unit, room: 1, stride: 0, act: "stand",
      x: centre[0] + x * unit, y: centre[1] + .045 * unit, z: centre[2] + z * unit,
      ahead: Math.cos(angle * Math.PI / 180), across: Math.sin(angle * Math.PI / 180),
      formal: suit, among: people => people.filter(p => p.id === suit),
    })) };
  }
  return {
    villaFinish, detail: drawDoralDetail, lagoonRoad, detailFrom: DETAIL_FROM, halfWidth, markings, lawns: doralLawnGround, venueSpans, hall,
    nightGlows(glow: (x: number, z: number, reach: number, peak: number) => void): void {
      for (const g of GLOWS) glow(...g);
      for (const [, , step] of VILLAS) glow(...villaPoint(step), 1.67, 82);
    },
    scene: (renderer: ConstructorParameters<typeof DoralScene>[0]) => new DoralScene(renderer),
  };
}
export type DoralDrawing = Awaited<ReturnType<typeof doralParts>>;
