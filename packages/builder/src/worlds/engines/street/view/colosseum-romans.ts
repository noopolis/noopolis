// The house of the Colosseum in dressed bodies: who sits on which seat with which face, which blocks this eye sees, what
// everybody does now and who is still on the way. The old figures stand in until the bodies are in.
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { headsFor, holdsRomans, romanOf, romansIn, seatRomans, TINTS, type Figure, type House } from "../../../shared/three/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { colosseumArrivals, colosseumSeating, type ColosseumSeat, type Stir } from "../layout/colosseum-crowd.ts";
import { faceSteps } from "../layout/colosseum-dress.ts";
import { keepsSeat, moodOf } from "../layout/colosseum-mood.ts";
import { hash01 } from "../layout/pompeii-venue-crowd.ts";
import { ROME_SHOW, showIsOn } from "../layout/rome-show-hours.ts";
import { visibleStreetWork } from "./street-idle-prepare.ts";
import type { Point3 } from "../layout/street-path-types.ts";

/** A bay of a rank: its people are seen or not seen together. */
interface Block { readonly first: number; readonly count: number; readonly at: Point3; readonly radius: number; readonly points: readonly Point3[] }
interface Seated { readonly house: House; readonly blocks: readonly Block[]; readonly there: Uint8Array; readonly calm: Uint8Array; readonly seats: readonly ColosseumSeat[]; minute: number; walks: Parameters<typeof seatRomans>[0]["walkers"] }
/** How far a seated head is above the feet, metres; and below how many pixels to a metre nobody is drawn. */
const HEAD = 1.25, SEEN_PX = 1;

const houses = new WeakMap<MapBuilding, Seated>();
function* seatSteps(map: CityMap, b: MapBuilding): WorkSteps<Seated> {
  const seats = colosseumSeating(map, b), n = seats.length, at = new Float32Array(n * 3), ahead = new Float32Array(n * 2), blocks: Block[] = [];
  const faces = yield* faceSteps(seats, headsFor, TINTS, M);
  const foot = (i: number): Point3 => [at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!];
  const who: ReturnType<typeof romanOf>[] = [], calm = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (i % 64 === 0) yield;
    const seat = seats[i]!, { id, at: [x, y, z], step, heading, dress } = seat;
    calm[i] = keepsSeat(seat) ? 1 : 0;
    const turn = heading + (hash01(id, 7) - .5) * .16, { head, tint } = faces[i]!;
    at.set([x, y - step, z], i * 3); ahead.set([Math.cos(turn), Math.sin(turn)], i * 2);
    who.push(romanOf(dress, head, tint, [hash01(id, 11), hash01(id, 12), hash01(id, 14), hash01(id, 15)]));
  }
  for (let first = 0, i = 1; i <= n; i++) if (i === n || seats[i]!.rank !== seats[first]!.rank || seats[i]!.bay !== seats[first]!.bay) {
    const all = Array.from({ length: i - first }, (_, k) => foot(first + k)), low = seats[first]!.row, high = seats[i - 1]!.row, ends = [low, high].flatMap((row) => { const own = all.filter((_, k) => seats[first + k]!.row === row); return [own[0]!, own.at(-1)!]; });
    const mid = [0, 1, 2].map((k) => all.reduce((sum, p) => sum + p[k]!, 0) / all.length) as [number, number, number];
    blocks.push({ first, count: i - first, at: mid, radius: Math.max(...all.map((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]))) + 1.8 / M, points: [...ends, mid].map(([x, y, z]) => [x, y + HEAD / M, z]) });
    first = i;
    yield;
  }
  return { house: { at, ahead, unit: 1 / M, who, blocks }, blocks, there: new Uint8Array(n).fill(1), calm, seats, minute: -1, walks: [] };
}

/** Is a block in the picture and large enough to see? */
export function inView({ perspective: eye, front, right, down, w, h, ...camera }: SceneCamera, { at: [x, y, z], radius }: { readonly at: readonly [number, number, number]; readonly radius: number }): boolean {
  if (!eye) { const p = camera.project([x, y, z]), pad = radius * camera.scale; return camera.scale >= SEEN_PX * M && p.x > -pad && p.y > -pad && p.x < w + pad && p.y < h + pad; }
  const dx = x - eye.eye[0]!, dy = y - eye.eye[1]!, dz = z - eye.eye[2]!, far = Math.hypot(dx, dy, dz);
  if (far <= radius) return true;
  if (eye.focal / (far - radius) < SEEN_PX * M) return false;
  const depth = -(dx * front[0] + dy * front[1] + dz * front[2]), beside = (along: number, half: number): boolean => (Math.abs(along) * eye.focal - depth * half) / Math.hypot(eye.focal, half) > radius;
  return depth > -radius && !beside(dx * right[0] + dy * right[1] + dz * right[2], w / 2) && !beside(dx * down[0] + dy * down[1] + dz * down[2], h / 2);
}

const hasHouse = (minute: number): boolean => minute >= ROME_SHOW.open && minute <= ROME_SHOW.end + 1;
/** Whether the house of this minute is drawn on a canvas: then its fighters are too, from the same frame on. */
export const houseSits = (minute: number, canvas: object, b: MapBuilding): boolean => hasHouse(minute) && holdsRomans(canvas) && (!visibleStreetWork(canvas) || houses.has(b));

/** Hands the house of this minute to the picture. Whether it is drawn: if not, the old figures are. `hides`: a wall or the
 *  awning between the eye and a point; `again` draws once more; `crew`: who else is in the arena. */
export function seatHouse(map: CityMap, b: MapBuilding, camera: SceneCamera, minute: number, stir: Stir | undefined, hides: (x: number, y: number, z: number) => boolean, again: () => void, crew: readonly Figure[], canvas: object): boolean {
  if (!hasHouse(minute) || !romansIn(again)) return false;
  let seated = houses.get(b);
  if (!seated) {
    const prepare = visibleStreetWork(canvas);
    if (prepare) {
      prepare(b, function* () {
        houses.set(b, yield* seatSteps(map, b));
        again();
      });
      return false;
    }
    houses.set(b, seated = finishSteps(seatSteps(map, b)));
  }
  const { house, blocks, there, calm, seats } = seated, full = showIsOn(minute);
  const seen = blocks.flatMap((block, i) => inView(camera, block) && !block.points.every(([x, y, z]) => hides(x, y, z)) ? [i] : []);
  if (full) { if (seated.minute !== -1) there.fill(1); seated.minute = -1; seated.walks = []; }
  else if (seated.minute !== minute) {
    const walks: { -readonly [K in keyof Seated["walks"][number]]: Seated["walks"][number][K] }[] = [];
    colosseumArrivals(map, b, minute, there, ({ at: [x, y, z], heading, stride = 0 }, i) => {
      walks.push({ id: seats[i]!.id, x, y, z, ahead: Math.cos(heading), across: Math.sin(heading), unit: 1 / M, act: "walk", stride: Math.abs(stride), room: 0, wears: house.who[i]! });
    });
    seated.minute = minute; seated.walks = walks;
  }
  const mood = moodOf(minute, performance.now() / 1000, stir), walkers = [...seated.walks, ...crew].filter(({ x, y, z }) => !hides(x, y + HEAD / M, z));
  return seatRomans({ house, seen, there, does: (i) => mood(i, calm[i] === 1), walkers, again }, canvas);
}
