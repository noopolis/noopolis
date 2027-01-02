// The Colosseum as the Detailed look draws it, in a chunk of its own that only the city with the building fetches.
import { citySolids, type SceneCamera } from "../../../shared/layout/index.ts";
import { asMesh, type CarvedStones, type CityMesh, type Figure, type OwnDraw } from "../../../shared/three/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { awningHides, FURLED } from "../layout/colosseum-awning.ts";
import { colosseumPeople, colosseumSeating, colosseumShell, sitterOf, type ColosseumSeat } from "../layout/colosseum-crowd.ts";
import { SAND_CORNERS } from "../layout/colosseum-cavea.ts";
import { FLOOR_HOLES } from "../layout/colosseum-ground.ts";
import { ARENA_A, ARENA_B, EMPEROR_SIDE, HALF_A, HALF_B, SAND, TOP } from "../layout/colosseum-plan.ts";
import { showIsOn } from "../layout/rome-show-hours.ts";
import type { Point3 } from "../layout/street-path-types.ts";
import { colosseumBody, type ColosseumBody } from "../three/colosseum-body.ts";
import { drawColosseumHouse } from "../three/colosseum-house.ts";
import { colosseumStones } from "../three/colosseum-stone-kit.ts";
import { drawStands, lookOf, type DrawnStands } from "../three/pompeii-stands.ts";
import { awningCrew, type AwningMoment } from "./colosseum-awning-crew.ts";
import type { ShipsScene, ShipsShow } from "./colosseum-ships.ts";
import { houseSits, seatHouse } from "./colosseum-romans.ts";
import { shellHides } from "./venue-shell-cull.ts";

/** How far a long shadow of the wall reaches past it; from where on the figures in the arches have limbs, and to
 * where the doors and columns are drawn as they were carved, metres. */
const SHADOW = 150, FIGURES = 260, STONES = 120;
/** Below this many pixels to a metre a full house is one model; and milliseconds a frame may spend on getting it ready. */
const HOUSE_PX = 6, HOUSE_MS = 3;
/** How far a head is above the place somebody sits or stands, world units. */
const HEAD = .5;
/** A rope of a hand's width 45 m up throws no shadow that anybody sees, and water would show it as a line. */
const ROPES = { shadeless: true } as const;

export type LiveModels = readonly { readonly mesh: CityMesh; readonly version: number; readonly first?: number; readonly shadeless?: boolean }[];
export type LiveGround = NonNullable<ShipsScene["groundCut"]>;
export interface LiveColosseum {
  /** The models for this camera and moment, once all are made; the awning is out or in; more frames are wanted. `again` draws once more. */
  draw(camera: SceneCamera, moment: AwningMoment, again: () => void): { readonly models: LiveModels | undefined; readonly out: boolean; readonly moving: boolean; readonly ships: "ready" | "on" | "wait"; readonly groundCut?: LiveGround | undefined };
  /** What draws itself for this eye: the carved stones, fetched once somebody comes near, and the boats and the water of the show. */
  own(camera: SceneCamera): OwnDraw | undefined;
  /** Its people for this camera; those under the cloth are left out unless the building lies `open`, which has none. */
  people(camera: SceneCamera, minute: number, open: boolean, canvas: object): DrawnStands;
  toggle(): void;
  /** Starts the show with ships of the year 80 while the house is full; `again` draws once its code is in. It ends by itself. */
  ships(again: () => void): void;
  /** For an eye in the sky: from where the arena is seen. The awning goes in while the show runs, for it would hide the half of it. */
  over(): ArenaView;
  /** What stands in place of an opened floor, or undefined while models are still made. */
  opened(floor: number, amount: number, camera: SceneCamera, bodies: CityMesh["robotBodies"]): OpenedColosseum | undefined;
}
/** The middle of the arena, the way the eye looks from the north, and half its length and width, in units. */
export interface ArenaView { readonly at: Point3; readonly yaw: number; readonly tilt: number; readonly half: readonly [long: number, wide: number] }
export interface OpenedColosseum {
  readonly layers: { mesh: CityMesh; alpha: number; floor?: number }[];
  /** The hole in the ground of the city. */
  readonly cavity: CityMesh | undefined;
  /** Names on the floor; those that begin with a room's own name in `rooms` move that room's sign. */
  readonly labels: readonly { readonly name: string; readonly at: Point3 }[];
  readonly rooms: ReadonlyMap<string, Point3>;
  /** The great stair where the buttons to the other floor hang. */
  readonly stair: Point3;
}

export function liveColosseum(map: CityMap, b: MapBuilding): LiveColosseum {
  const body = colosseumBody(map, b), crew = awningCrew(), versions = new WeakMap<CityMesh, number>();
  let ships: { readonly show: ShipsShow; readonly long: number } | undefined, began: number | undefined, wanted = false, out = false, aside = false;
  /** The second of the show, or undefined while there is none. */
  const second = (): number | undefined => {
    const t = ships && began !== undefined ? (performance.now() - began) / 1000 : undefined;
    if (t !== undefined && ships && t >= ships.long) { began = undefined; if (aside && !out) crew.toggle(); aside = false; }
    return began === undefined ? undefined : t;
  };
  let stones: CarvedStones | undefined, asked = false;
  const nearStones = (camera: SceneCamera): CarvedStones | undefined => {
    if (distance(body, camera) > STONES || !overRim(body, camera)) return undefined;
    if (!asked) { asked = true; void colosseumStones(body.site).then((made) => { stones = made; }, () => { asked = false; }); }
    return stones;
  };
  /** Columns, doors and floors: plain, or the floors that lie round the carved stones once those can be drawn. */
  const rest = (camera: SceneCamera): "plain" | "paved" => nearStones(camera)?.ready ? "paved" : "plain";
  let cloth = FURLED, minute = 0, dressed = 0, romans = false, few: readonly ColosseumSeat[] | undefined, house: CityMesh | undefined, count = 0, cavity: CityMesh | undefined, redraw = (): void => {};
  const model = (mesh: CityMesh): { mesh: CityMesh; version: number } => {
    let version = versions.get(mesh);
    if (version === undefined) versions.set(mesh, version = ++count);
    return { mesh, version };
  };
  /** The house in one model, where that is what this eye sees; made ready over some frames before. */
  const farHouse = (camera: SceneCamera): CityMesh | undefined => {
    if (romans || !showIsOn(minute) || pixels(body, camera) >= HOUSE_PX) return undefined;
    const seats = few ??= colosseumSeating(map, b).filter((seat) => seat.few), until = performance.now() + HOUSE_MS;
    while (dressed < seats.length && performance.now() < until) lookOf(seats[dressed++]!, sitterOf);
    return house ??= dressed < seats.length ? undefined : drawColosseumHouse(seats, (seat) => lookOf(seat, sitterOf));
  };
  let fights: typeof import("./colosseum-fights.ts").arenaFights | undefined, fetching = false;
  /** Who fights on the sand while no ships are there, for an eye that sees it. */
  const onSand = (camera: SceneCamera, now: number, sits: boolean): readonly Figure[] => {
    if (!sits || wanted || !showIsOn(now) || !near(body, camera) || !overRim(body, camera)) return [];
    if (!fights && !fetching) { fetching = true; void import("./colosseum-fights.ts").then(({ arenaFights }) => { fights = arenaFights; redraw(); }, () => { fetching = false; }); }
    return fights?.(body.site, b, now, performance.now() / 1000) ?? [];
  };
  const [ax, ay, az] = body.site.put(0, 0, SAND), [nx, , nz] = body.site.put(0, -1, SAND);
  return {
    over() {
      if (out) { crew.toggle(); aside = true; }
      return { at: [ax, ay, az], yaw: Math.atan2(nx - ax, nz - az), tilt: 1, half: [ARENA_A / CITY_UNIT, ARENA_B / CITY_UNIT] };
    },
    own(camera) {
      const parts = [nearStones(camera), began !== undefined && overRim(body, camera) ? ships?.show.own : undefined].filter((part) => part !== undefined);
      return parts.length ? { emit: (stage) => { for (const part of parts) part.emit(stage); }, dispose: () => { for (const part of parts) part.dispose(); } } : undefined;
    },
    toggle: () => { crew.toggle(); aside = false; },
    ships(again) {
      if (began !== undefined || wanted || !showIsOn(minute)) return;
      wanted = true;
      void import("./colosseum-ships.ts").then(({ shipsShow, SHOW_LONG }) => { ships ??= { show: shipsShow(body.site), long: SHOW_LONG }; began = performance.now(); }).finally(() => { wanted = false; again(); });
    },
    opened(floor, amount, camera, bodies) {
      if (!body.step()) return undefined;
      const shell = Math.min(1, 2 * (1 - amount)), sign = ([name, u, v, h]: Sign) => ({ name, at: body.site.put(u, v, h) });
      const signs = { stair: body.site.put(38, 50, floor === 0 ? 13 : TOP), labels: SIGNS[floor === 0 ? "ground" : "seats"].map(sign), rooms: new Map(ROOMS[floor === 0 ? "ground" : "seats"].map(sign).map(({ name, at }) => [name, at])) };
      const full = floor !== 0 && farHouse(camera);
      if (floor !== 0) return { layers: [...(["outside", "cavea", "farFigures", rest(camera)] as const).map((name) => body.part(name)!), ...(full ? [full] : [])].map((mesh) => ({ mesh, alpha: 1 })), cavity: undefined, ...signs };
      const ground = body.opened();
      ground.robotBodies.splice(0, Infinity, ...bodies);
      return { layers: [{ mesh: ground, alpha: 1, floor }, ...(shell > 0 ? (["outside", "cavea", "plain"] as const).map((name) => ({ mesh: body.part(name)!, alpha: shell })) : [])], cavity: cavity ??= holeOf(body), ...signs };
    },
    draw(camera, moment, again) {
      redraw = again;
      const sun = moment.sun && body.site.along(...moment.sun), awning = crew.at({ ...moment, sun }, performance.now());
      out = awning.out;
      cloth = awning.state; minute = moment.minute;
      const t = second(), word = t !== undefined || wanted ? "on" : showIsOn(minute) ? "ready" : "wait";
      if (!body.step()) return { models: undefined, out: awning.out, moving: true, ships: word };
      const away = distance(body, camera), close = away < FIGURES, seen = near(body, camera), over = seen && overRim(body, camera), full = over && farHouse(camera), scene = over && t !== undefined ? ships?.show.at(t) : undefined, wet = !!scene?.groundCut;
      const meshes = seen ? [body.part("outside")!, ...(over ? [body.part("cavea")!, body.part(rest(camera))!, ...(full ? [full] : []), ...(scene?.meshes ?? [])] : []), body.part("masts")!, body.cloth(awning.state),
        body.part(close ? "figures" : "farFigures")!] : [];
      return { models: meshes.map((mesh) => ({ ...model(mesh), ...(wet && (mesh === body.part("cavea") ? { first: SAND_CORNERS } : mesh === body.part("masts") && ROPES)) })), out: awning.out, moving: awning.moving || t !== undefined, ships: word, groundCut: scene?.groundCut };
    },
    people: (camera, now, open, canvas) => {
      const sits = houseSits(now, canvas, b), t = open ? undefined : second(), { items: inShow, crew } = ships && t !== undefined ? ships.show.people(camera, t, out, sits) : { items: [], crew: open ? [] : onSand(camera, now, sits) }, stir = ships && t !== undefined ? { level: ships.show.thrill(t), beat: Math.floor(t / 1.7) } : undefined;
      const eye = camera.perspective?.eye, shell = colosseumShell(map, b), [cx, , cz] = body.site.put(0, 0, 0);
      const metres = (x: number, y: number, z: number): readonly [number, number, number] => { const [u, h, v] = body.site.along(x - cx, y - body.site.y0, z - cz); return [u * CITY_UNIT, v * CITY_UNIT, h * CITY_UNIT]; };
      const from = eye && !open && cloth.some((n) => n) ? metres(eye[0]!, eye[1]!, eye[2]!) : undefined;
      const hidden = (x: number, y: number, z: number, up = 0): boolean => !!eye && (shellHides(shell, eye, x, y, z) || !!from && awningHides(cloth, from, metres(x, y + up, z)));
      romans = seatHouse(map, b, camera, now, stir, hidden, redraw, crew, canvas);
      if (romans || house && farHouse(camera)) return { poses: [], items: inShow };
      const stands = drawStands({ venue: "colosseum", specks: true, idOf: sitterOf, people: (emit, view) => { colosseumPeople(map, b, now, emit, view, stir); } }, camera, (x, y, z) => hidden(x, y, z, HEAD));
      return inShow.length ? { poses: stands.poses, items: [...stands.items, ...inShow] } : stands;
    },
  };
}

type Sign = readonly [name: string, u: number, v: number, h: number];
/** The names on the two opened floors, and where the rooms of the plan lie in the building. */
const SIGNS: Readonly<Record<"ground" | "seats", readonly Sign[]>> = {
  ground: [
    ["Emperor's gate", 0, 74 * EMPEROR_SIDE, 7], ["Covered passage of Commodus", 24.5, 40, 1], ["Gate of the giver of the games", 0, -74 * EMPEROR_SIDE, 7], ["Gate of the parade", -90, 0, 7], ["Gate of the dead", 90, 0, 7],
    ["Great stairs: 36", -38, 52, 13], ["Stairs to the first rank", -15, 38, 7], ["Lifts for animals and people: 32", 27, -14, 0], ["Ramps for scenery: 20", 10, 9, 0],
    ["Tunnel to the gladiators' school", 60, 0, 0],
  ],
  seats: [["Box of the giver of the games", 0, -27 * EMPEROR_SIDE, 10], ["Senators", -36, 14, 6], ["First rank", 50, -24, 11], ["Second rank", 62, 32, 22], ["Women, under the colonnade", -70, -38, 46]],
};
const ROOMS: typeof SIGNS = { ground: [["Spoliarium", 47, 0, 1]], seats: [["Imperial Pulvinar", 0, 27 * EMPEROR_SIDE, 10], ["Media Cavea", -56, 30, 20], ["Summa Cavea Porticus", 40, -62, 46]] };

/** The outline of the arena and of the holes in the ground floor: there the ground of the city gives way. */
function holeOf({ site }: ColosseumBody): CityMesh {
  const m = citySolids(), rim = Array.from({ length: 48 }, (_, i) => site.put(ARENA_A * Math.cos(i * Math.PI / 24), ARENA_B * Math.sin(i * Math.PI / 24), SAND));
  m.face(rim, "#000000");
  for (const hole of FLOOR_HOLES) m.face(hole.map(([u, v]) => site.put(u, v, 0)), "#000000");
  return asMesh(m);
}

/** Metres from the eye to the middle of the arena, less the building's half length; a parallel view counts its scale. */
function distance({ site }: ColosseumBody, camera: SceneCamera): number {
  const eye = camera.perspective?.eye, [x, , z] = site.put(0, 0, 0);
  if (eye) return Math.hypot(eye[0]! - x, eye[2]! - z) * CITY_UNIT - HALF_A;
  return camera.scale > 6 ? 0 : Infinity;
}

/** Pixels a metre covers in the middle of the arena. */
function pixels({ site }: ColosseumBody, camera: SceneCamera): number {
  const eye = camera.perspective, [x, y, z] = site.put(0, 0, 0);
  return (eye ? eye.focal / Math.max(eye.near, Math.hypot(eye.eye[0]! - x, eye.eye[1]! - y, eye.eye[2]! - z)) : camera.scale) / CITY_UNIT;
}

/** Is any of the building or its shadow in the picture? */
function near(body: ColosseumBody, camera: SceneCamera): boolean {
  const [x, y, z] = body.site.put(0, 0, TOP / 2), radius = (HALF_A + SHADOW) / CITY_UNIT, eye = camera.perspective;
  if (!eye) { const p = camera.project([x, y, z]), pad = radius * camera.scale; return p.x > -pad && p.y > -pad && p.x < camera.w + pad && p.y < camera.h + pad; }
  const dx = x - eye.eye[0]!, dy = y - eye.eye[1]!, dz = z - eye.eye[2]!, { front, right, down, w, h } = camera, depth = -(dx * front[0] + dy * front[1] + dz * front[2]);
  const beside = (along: number, half: number): boolean => (Math.abs(along) * eye.focal - depth * half) / Math.hypot(eye.focal, half) > radius;
  return depth > -radius && !beside(dx * right[0] + dy * right[1] + dz * right[2], w / 2) && !beside(dx * down[0] + dy * down[1] + dz * down[2], h / 2);
}

/** Can this eye see into the bowl: from above its rim, or from inside it? */
function overRim({ site }: ColosseumBody, camera: SceneCamera): boolean {
  const eye = camera.perspective?.eye;
  if (!eye) return true;
  const [cx, , cz] = site.put(0, 0, 0), [u, h, v] = site.along(eye[0]! - cx, eye[1]! - site.y0, eye[2]! - cz);
  return h * CITY_UNIT > TOP - 4 || (u * CITY_UNIT / HALF_A) ** 2 + (v * CITY_UNIT / HALF_B) ** 2 < 1;
}
