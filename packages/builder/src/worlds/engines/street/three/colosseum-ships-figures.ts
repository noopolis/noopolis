// The ships and the men of the show as they are drawn: a galley as one instanced model with its oars on bones, and where
// each man of it stands with what he holds (colosseum-crew-poses.ts).
import { poseFloats, type SceneCamera, type Triple } from "../../../shared/layout/index.ts";
import { crowdFigure, crowdLook, type CrowdLook, type Figure, type TrafficItem } from "../../../shared/three/index.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import type { ColosseumSite } from "../layout/colosseum-plan.ts";
import { rowed, SHIPS, shipAt, STRIKE, type Ship, type ShipAt } from "../layout/colosseum-ships-course.ts";
import { HANDS, handAt, type Hand, type HandAt } from "../layout/colosseum-ships-crew.ts";
import { eased, HULL, SHOW, waterAt } from "../layout/colosseum-ships-plan.ts";
import { dressedId } from "../layout/pompeii-venue-crowd.ts";
import { crewman, SITTING, type Hold } from "./colosseum-crew-poses.ts";
import type { BoatMoment, DrawnFleet } from "./colosseum-fleet.ts";
import { aboard, alongOar, benchAt, galley, galleyPose, HELM_GRIP, PORT, SEAT, SITS, PLANKS, type OarAt } from "./colosseum-ships-hull.ts";

/** The colour of each fleet's paint, crests and shields: red as traces on the ship of Pisa, and a blue-green for the other. */
const FLEETS: readonly (readonly number[])[] = [[.42, .13, .09], [.12, .26, .28]];
/** Metres a ship makes with one stroke; how far outside its port an oar ends; and pixels to a metre where a man is there at all. */
const STROKE = 6, BLADE = HULL.oar - PORT.inside - .15, SEEN_PX = 2;
/** Pixels to a metre from where on a ship throws a shadow: one that moves has the shadows of the whole view drawn again. The men on board throw none. */
const SHIP_SHADE_PX = 8;

/** A tunic soaked with water, whatever colour it had. */
const WET: readonly number[] = [.13, .12, .1];
const wears = new Map<string, CrowdLook>();
/** What a man wears: a fighter his cloak until he goes overboard, everybody in the water one dark wet tunic. */
function lookOf({ id, job }: Hand, wet: boolean): CrowdLook {
  const key = wet ? `${id}/wet` : id;
  let look = wears.get(key);
  if (!look) { const dress = job === "fight" && !wet ? "miles-sagum" : "tunica-opifex", worn = crowdLook(dressedId(id, [dress], "man"), dress); wears.set(key, look = wet ? { ...worn, ink: WET } : worn); }
  return look;
}

/** How far an oar that nobody holds dips, so that its blade floats however the ship lies. */
function afloat(i: number, ahead: number, { list, sunk }: ShipAt): number {
  let up = -.5, down = 1.2;
  for (let n = 0; n < 10; n++) { const dip = (up + down) / 2; if (aboard(alongOar(i % HULL.oars, i < HULL.oars ? -1 : 1, { ahead, dip }, BLADE), list, sunk)[1] > -.04) up = dip; else down = dip; }
  return up;
}
/** The oars of a ship: how far each is in its stroke, or drawn along the side where there is no room or no one rows. */
export function oarsOf(ship: Ship, s: ShipAt, t: number): readonly OarAt[] {
  const strokes = rowed(ship, t) / STROKE, since = t - SHOW.fight - ship.late, tight = eased(Math.min(1, Math.max(0, (Math.abs(s.u) - 28.5) / 5)));
  const beside = ship.role === "boards" || ship.role === "boarded" ? eased(Math.min(1, Math.max(0, (since - 10) / 6))) * (1 - eased(Math.min(1, Math.max(0, (t - SHOW.fight - 68) / 5)))) : 0, limp = ship.role === "struck" ? eased(Math.min(1, Math.max(0, since - STRIKE))) : 0;
  return Array.from({ length: HULL.oars * 2 }, (_, i) => {
    const phase = ((strokes + (i % HULL.oars) * .012) % 1 + 1) % 1, pull = phase < .45, k = pull ? phase / .45 : (phase - .45) / .55;
    const ahead = pull ? .42 - .7 * eased(k) : -.28 + .7 * eased(k), dip = pull ? .38 : .38 - .17 * Math.sin(k * Math.PI);
    // Trailing astern along the side: in the gate, beside a bound ship on the left, and where nobody holds them.
    const off = Math.max(tight, i < HULL.oars ? beside : 0, limp * (i < HULL.oars ? 1 : .8)), way = -1.38;
    const at = ahead + (way - ahead) * off;
    return { ahead: at, dip: dip + ((limp ? afloat(i, at, s) : .16) - dip) * Math.max(off, limp) };
  });
}

const buffers = new Map<string, Float32Array<ArrayBuffer>>();
const bufferOf = (id: string): Float32Array<ArrayBuffer> => { let b = buffers.get(id); if (!b) buffers.set(id, b = new Float32Array(poseFloats)); return b; };

/** Everything of the show that moves, for this camera at second `t`. The boats go to `fleet` where it can draw them, else they are plain ones among the items. */
export function drawFleets(site: ColosseumSite, camera: SceneCamera, t: number, fleet?: DrawnFleet, cover = 0, dressed = false): { readonly items: TrafficItem[]; readonly crew: readonly Figure[] } {
  const items: TrafficItem[] = [], boats: BoatMoment[] = [], water = waterAt(t), [ox, , oz] = site.put(0, 0, 0), [ex, , ez] = site.put(M, 0, 0), east = Math.atan2(ez - oz, ex - ox);
  const turnOf = (heading: number): readonly [number, number] => [Math.cos(heading + east), Math.sin(heading + east)];
  const eye = camera.perspective, seen = (u: number, v: number, h: number, pad: number): number => {
    const [x, y, z] = site.put(u, v, h);
    if (!eye) return camera.scale / M;
    const dx = x - eye.eye[0]!, dy = y - eye.eye[1]!, dz = z - eye.eye[2]!, { front, right, down, w, h: tall } = camera, depth = -(dx * front[0] + dy * front[1] + dz * front[2]);
    if (depth < -pad) return 0;
    const k = eye.focal / Math.max(eye.near, depth), across = Math.abs(dx * right[0] + dy * right[1] + dz * right[2]) * k, along = Math.abs(dx * down[0] + dy * down[1] + dz * down[2]) * k;
    return across < w / 2 + pad * k && along < tall / 2 + pad * k ? eye.focal / Math.max(eye.near, Math.hypot(dx, dy, dz)) / M : 0;
  };
  const ships = new Map<number, { readonly s: ShipAt; readonly oars: readonly OarAt[]; readonly bob: number }>();
  if (water !== undefined) for (const ship of SHIPS) {
    const s = shipAt(ship, t);
    if (!s || Math.abs(s.u) > 49) continue;
    const calm = s.sunk ? .25 : 1, bob = calm * Math.sin(t * 1.3 + ship.id * 1.7) * .02, at = { s: { ...s, list: s.list + calm * Math.sin(t * .9 + ship.id) * .012, sunk: s.sunk - bob }, oars: oarsOf(ship, s, t), bob };
    ships.set(ship.id, at);
    const moves = s.speed > .5;
    const px = seen(s.u, s.v, water, 8), place = { at: site.put(s.u, s.v, water), turn: turnOf(s.heading), pose: galleyPose(at.s.list, at.s.sunk, calm * Math.sin(t * 1.1 + ship.id * 2.3) * .008, at.oars, Math.sin(t * .5 + ship.id) * .5, bufferOf(`ship.${ship.id}`)) }, paint = FLEETS[ship.fleet]!;
    boats.push({ ...place, paint, id: ship.id, px, shade: px >= SHIP_SHADE_PX, hull: { u: s.u, v: s.v, heading: s.heading, speed: s.speed, sunk: at.s.sunk, rowed: rowed(ship, t) } });
    if (!fleet?.ready) items.push({ mesh: galley(), ...place, scale: 1 / M, step: 0, cabin: px < SHIP_SHADE_PX, ink: paint, ...(moves && { mode: "boat" }) } as TrafficItem);
  }
  fleet?.set(boats, water, t, cover);
  // Everybody of the show: in the dressed bodies of the house, or as the crowd's figure of a few faces until those are in.
  const crew: Figure[] = [];
  for (const hand of HANDS) {
    const at = handAt(hand, t);
    if (!at) continue;
    const on = at.aboard && ships.get(at.aboard.ship), row = hand.job === "row" && !!on;
    if (at.aboard && (!on || water === undefined)) continue;
    let foot: readonly [number, number, number], heading: number;
    if (on) {
      const { s } = on, own: Triple = row ? [benchAt(hand.n % HULL.oars) + SITS.x, SEAT - SITTING, at.aboard!.at[2] * SITS.z] : [...at.aboard!.at], [x, y, z] = aboard(own, s.list, s.sunk), c = Math.cos(s.heading), n = Math.sin(s.heading);
      foot = [s.u + x * c - z * n, s.v + x * n + z * c, water! + y]; heading = s.heading + at.aboard!.turn;
    } else { foot = at.at!; heading = at.heading!; }
    if (seen(foot[0], foot[1], foot[2], 1) < SEEN_PX) continue;
    const fleetOf = SHIPS[hand.ship]?.fleet ?? 0, [x, y, z] = site.put(foot[0], foot[1], foot[2]), [ahead, across] = turnOf(heading);
    const man = dressed ? crewman(hand, fleetOf, { at, t, floor: row ? PLANKS - SEAT + SITTING : 0, hold: on && holdOf(hand, at, on.oars), list: on ? on.s.list : 0 }) : undefined;
    if (man) { crew.push(Object.assign(man, { x, y, z, ahead, across, unit: 1 / M })); continue; }
    const look = lookOf(hand, at.doing === "jump" || at.doing === "swim" || at.doing === "climb"), up = at.doing === "cheer" || at.doing === "fence" || at.doing === "jump" ? "cheer" : undefined;
    items.push({ mesh: crowdFigure(row ? "seated" : "standing", up), at: site.put(foot[0], foot[1], foot[2] - (at.doing === "swim" ? .95 : 0)), turn: [ahead, across], cabin: ships.size > 0, scale: PEOPLE_SCALE * look.scale, step: 0, ink: hand.job === "fight" ? FLEETS[fleetOf]! : look.ink, palette: look.palette });
  }
  return { items, crew };
}

/** What a man on board holds: the loom of his oar, or the bar of the helm. He looks astern at his oar and ahead at the helm. */
function holdOf(hand: Hand, at: HandAt, oars: readonly OarAt[]): Hold | undefined {
  if (at.doing === "steer") {
    const [x, y, z] = at.aboard!.at, grip = (side: number): Triple => [-side * HELM_GRIP.z + z, HELM_GRIP.y - y, HELM_GRIP.x - x];
    return { at: [grip(-1), grip(1)], way: [1, 0, 0], thick: .025 };
  }
  const k = hand.n % HULL.oars, side = hand.n < HULL.oars ? -1 : 1, oar = oars[hand.n];
  // Nobody reaches an oar that trails along the side.
  if (at.doing !== "row" || !oar || oar.ahead < -.6) return undefined;
  const hold = (d: number): Triple => { const p = alongOar(k, side, oar, d); return [p[2] - side * SITS.z, p[1] - SEAT + SITTING, benchAt(k) + SITS.x - p[0]]; }, a = hold(-.86), b = hold(-.54), [left, right] = a[0] > b[0] ? [a, b] : [b, a];
  return { at: [left, right], way: [left[0] - right[0], left[1] - right[1], left[2] - right[2]], thick: .032 };
}
