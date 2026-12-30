// The ships and the men of the show as they are drawn: a galley as one instanced model with its oars on bones, a man near
// the eye as the crowd's joined body with his limbs set to his work, and further off as the crowd's figure of a few faces.
import {
  apply, bone, boneCount, euler, mul, poseFloats, restPose, robotSeatHeight, skinMatrices, solvePose, walkPhaseFromDistance,
  type BodyPose, type Mat3, type RestSkeleton, type SceneCamera, type Triple,
} from "../../../shared/layout/index.ts";
import { ball, crowdBody, crowdFigure, crowdLook, lookPart, shell, tinted, type CityMesh, type CrowdBody, type CrowdLook, type TrafficItem } from "../../../shared/three/index.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import type { ColosseumSite } from "../layout/colosseum-plan.ts";
import { rowed, SHIPS, shipAt, STRIKE, type Ship, type ShipAt } from "../layout/colosseum-ships-course.ts";
import { HANDS, handAt, type Hand, type HandAt } from "../layout/colosseum-ships-crew.ts";
import { eased, HULL, SHOW, waterAt } from "../layout/colosseum-ships-plan.ts";
import { dressedId } from "../layout/pompeii-venue-crowd.ts";
import type { BoatMoment, DrawnFleet } from "./colosseum-fleet.ts";
import { aboard, alongOar, benchAt, galley, galleyPose, HELM_GRIP, PORT, SEAT, SITS, PLANKS, type OarAt } from "./colosseum-ships-hull.ts";

/** The colour of each fleet's paint, crests and shields: red as traces on the ship of Pisa, and a blue-green for the other. */
const FLEETS: readonly (readonly number[])[] = [[.42, .13, .09], [.12, .26, .28]];
/** Metres a ship makes with one stroke; how far outside its port an oar ends; pixels to a metre where a man has limbs, where he is there at all, and how many have limbs. */
const STROKE = 6, BLADE = HULL.oar - PORT.inside - .15, JOINED_PX = 22, SEEN_PX = 2, JOINED_MAX = 48;
/** Pixels to a metre from where on a ship throws a shadow: one that moves has the shadows of the whole view drawn again. The men on board throw none. */
const SHIP_SHADE_PX = 8;
const TREAD = (SEAT - PLANKS) / M, HIPS = robotSeatHeight * PEOPLE_SCALE * M;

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

const pair = ([left = 0, right = 0]: readonly number[]): readonly [number, number] => [left, right];
const ARM = pair(bone.upperArm), FORE = pair(bone.forearm), HAND = pair(bone.hand), FOOT = pair(bone.foot);
const kept = new WeakMap<CrowdBody, RestSkeleton>();
const restOf = (body: CrowdBody): RestSkeleton => { let rest = kept.get(body); if (!rest) kept.set(body, rest = body.mesh.skin!.rest); return rest; };
const length = (a: Triple, b: Triple): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The limbs of a man at his work, in his own frame (+X ahead, +Z to his right). `grips` are the places his hands hold. */
function poseOf(rest: RestSkeleton, hand: Hand, doing: HandAt["doing"], t: number, gone: number, grips: readonly Triple[] | undefined, lean: number): BodyPose {
  const pose = restPose(rest), j = rest.joints, arm = length(j[ARM[0]]!, j[FORE[0]]!) + length(j[FORE[0]]!, j[HAND[0]]!), beat = t + (hand.n * .37 + hand.ship * .61) % 5;
  const from = (side: 0 | 1, [x, y, z]: Triple, pole: Triple = [-.4, -1, side ? .5 : -.5]): void => { const s = j[ARM[side]]!; pose.hands[side] = { at: [s[0] + x * arm, s[1] + y * arm, s[2] + z * arm], pole }; };
  if (doing === "row" || doing === "steer") {
    pose.pelvis = [lean, 0, 0]; pose.head = [-lean * .5, 0, 0];
    grips?.forEach((at, i) => { pose.hands[i as 0 | 1] = { at: [...at], pole: [-.3, -1, i ? .35 : -.35] }; });
  } else if (doing === "swim") {
    // Flat in the water, face ahead: one arm over and one under, the legs beating.
    const pelvis = j[bone.pelvis]!, k = gone * 2.6;
    pose.root = [-pelvis[0] - .1, -pelvis[1] - .035, -pelvis[2]]; pose.pelvis = [-1.46, Math.sin(k) * .14, 0]; pose.chest = [.1, 0, 0]; pose.head = [.85, 0, 0];
    for (const side of [0, 1] as const) {
      const a = k + side * Math.PI;
      pose.hands[side] = { at: [.36 + Math.cos(a) * arm * .8, .02 + Math.sin(a) * arm * .55, (side ? 1 : -1) * .13], pole: [-.2, 1, side ? .6 : -.6] };
      pose.feet[side] = { at: [-.62, -.16 + Math.sin(k * 2.4 + side * Math.PI) * .07, (side ? 1 : -1) * .06], pole: [0, -1, 0], turn: [-1.3, 0, 0] };
    }
  } else if (doing === "jump") { from(0, [.2, .75, -.5]); from(1, [.2, .75, .5]); for (const side of [0, 1] as const) pose.feet[side] = { ...pose.feet[side], at: [j[FOOT[side]]![0] + (side ? .12 : -.06), j[FOOT[side]]![1] + .12, j[FOOT[side]]![2]] };
  } else if (doing === "climb") { from(0, [.8, .35, 0]); from(1, [.8, .1, 0]); pose.pelvis = [-.25, 0, 0]; pose.feet[1] = { ...pose.feet[1], at: [j[FOOT[1]]![0] + .16, j[FOOT[1]]![1] + .2, j[FOOT[1]]![2]] };
  } else if (doing === "cheer") { const up = Math.sin(beat * 6) * .1; from(0, [.12, .8 + up, -.3], [0, 0, -1]); from(1, [.12, .8 - up, .3], [0, 0, 1]);
  } else if (doing === "horn") { from(0, [.62, .1, .32]); from(1, [.45, .12, -.3]); pose.head = [.12, 0, 0];
  } else if (doing === "fence") {
    // The shield before the breast, and a blow every second or so.
    const blow = Math.max(0, Math.sin(beat * 4.3 + Math.sin(beat * 1.7))) ** 2;
    pose.pelvis = [-.08 - blow * .1, 0, 0]; pose.chest = [0, 0, .25 - blow * .5];
    from(0, [.62, -.22, .28]); from(1, [.12 + blow * .72, .3 - blow * .25, .12], [-.5, .2, 1]);
    pose.feet[0] = { ...pose.feet[0], at: [j[FOOT[0]]![0] + .1, j[FOOT[0]]![1], j[FOOT[0]]![2]] }; pose.feet[1] = { ...pose.feet[1], at: [j[FOOT[1]]![0] - .1, j[FOOT[1]]![1], j[FOOT[1]]![2]] };
  } else if (hand.job === "fight") { from(0, [.4, -.62, .1]); from(1, [.25, -.72, .1]);
  } else if (hand.job === "row") { from(0, [.45, -.6, .1]); from(1, [.45, -.6, -.1]); pose.pelvis = [-.12 + Math.sin(beat) * .05, 0, 0]; pose.head = [0, 0, Math.sin(beat * .7) * .4]; }
  if (doing === "walk") { const phase = walkPhaseFromDistance(gone / M, .6); for (const side of [0, 1] as const) { const swing = Math.sin(phase + side * Math.PI), f = j[FOOT[side]]!; pose.feet[side] = { ...pose.feet[side], at: [f[0] + swing * .13, f[1] + Math.max(0, Math.cos(phase + side * Math.PI)) * .06, f[2]] }; from(side, [-swing * .3, -.9, side ? .1 : -.1]); } }
  return pose;
}

/** Helmet, round shield and wooden sword of a fighter, and the straight trumpet; each hangs on the bone that carries it. */
const kits = new WeakMap<RestSkeleton, { readonly arms: CityMesh; readonly horn: CityMesh }>();
let kitCount = 0;
function kitOf(rest: RestSkeleton): { readonly arms: CityMesh; readonly horn: CityMesh } {
  const hit = kits.get(rest);
  if (hit) return hit;
  const j = rest.joints, no = kitCount++, make = (name: string, parts: readonly (readonly [bone: number, draw: (m: Parameters<Parameters<typeof lookPart>[2]>[0]) => void])[]): CityMesh => {
    const marks: number[] = [], mesh = lookPart(`colosseum/${name}/${no}`, [0, 1], (m) => { for (const [b, draw] of parts) { const at = m.faces.length; draw(m); for (let i = at; i < m.faces.length; i++) for (let k = 2; k < m.faces[i]!.points.length; k++) marks.push(b, b, b); } }, true);
    const buffer = new Float32Array(mesh.vertexCount * 2);
    marks.forEach((b, i) => { buffer[i * 2] = b; });
    mesh.skin = { rest, measures: { armZ: 0, legZ: 0, tune: 1, legR: 0 }, buffer };
    return mesh;
  };
  const head = j[bone.head]!, left = j[HAND[0]]!, elbow = j[FORE[0]]!, right = j[HAND[1]]!, BRONZE = "#a5803f", WOOD = "#a98658";
  const arms = make("arms", [
    [bone.head, (m) => {
      shell(m, "y", [[head[0], head[1] + .1, 0, .098, .09], [head[0], head[1] + .17, 0, .1, .092], [head[0] - .01, head[1] + .235, 0, .07, .066], [head[0] - .01, head[1] + .26, 0, .02, .02]], BRONZE, 10, 1);
      shell(m, "y", [[head[0], head[1] + .098, 0, .135, .115], [head[0], head[1] + .11, 0, .135, .115]], BRONZE, 10, 1);
      for (let k = 0; k < 6; k++) ball(m, head[0] + .1 - k * .042, head[1] + .285 - Math.abs(k - 2) * .011, 0, .035, .05, .016, tinted, 6);
    }],
    [FORE[0], (m) => {
      const x = (left[0] + elbow[0]) / 2, y = (left[1] + elbow[1]) / 2, z = Math.min(left[2], elbow[2]) - .05, disc = (r: number, off: number, paint: string): void => { m.face(Array.from({ length: 14 }, (_, i) => [x + Math.cos(i * Math.PI / 7) * r, y + Math.sin(i * Math.PI / 7) * r, z - off]), paint, 1); m.face(Array.from({ length: 14 }, (_, i) => [x + Math.cos(-i * Math.PI / 7) * r, y + Math.sin(-i * Math.PI / 7) * r, z - off + .008]), "#6f5436", .8); };
      disc(.225, 0, "#d9c9a4"); disc(.2, .01, tinted); disc(.07, .025, BRONZE);
    }],
    [HAND[1], (m) => { shell(m, "y", [[right[0] + .02, right[1] - .43, right[2], .006, .008], [right[0] + .02, right[1] - .38, right[2], .02, .008], [right[0] + .02, right[1] - .06, right[2], .022, .009], [right[0] + .02, right[1] - .055, right[2], .05, .02], [right[0] + .02, right[1] + .05, right[2], .014, .014]], WOOD, 6, 1); }],
  ]);
  const horn = make("horn", [[bone.head, (m) => { const y = head[1] + .055, n = 7; for (let k = 0; k < n; k++) for (let i = 0; i < 7; i++) { const at = (q: number, a: number): number[] => { const d = q / n, r = .008 + .006 * d + (d > .8 ? (d - .8) * .22 : 0); return [head[0] + .08 + d * .82, y + d * .1 + Math.cos(a) * r, Math.sin(a) * r]; }, a = i * Math.PI * 2 / 7, b = (i + 1) * Math.PI * 2 / 7; m.face([at(k, a), at(k, b), at(k + 1, b), at(k + 1, a)], BRONZE, 1); } }]]);
  const made = { arms, horn };
  kits.set(rest, made);
  return made;
}

/** A body turned with the ship it is on, about its own feet. */
function tilted(pose: Float32Array, by: Mat3): Float32Array {
  for (let b = 1; b < boneCount; b++) {
    const o = b * 12, r = mul(by, [pose[o]!, pose[o + 1]!, pose[o + 2]!, pose[o + 4]!, pose[o + 5]!, pose[o + 6]!, pose[o + 8]!, pose[o + 9]!, pose[o + 10]!]), p = apply(by, [pose[o + 3]!, pose[o + 7]!, pose[o + 11]!]);
    for (let n = 0; n < 3; n++) { pose[o + n * 4] = r[n * 3]!; pose[o + n * 4 + 1] = r[n * 3 + 1]!; pose[o + n * 4 + 2] = r[n * 3 + 2]!; pose[o + n * 4 + 3] = p[n]!; }
  }
  return pose;
}

const white: readonly number[] = [1, 1, 1];
const buffers = new Map<string, Float32Array<ArrayBuffer>>();
const bufferOf = (id: string): Float32Array<ArrayBuffer> => { let b = buffers.get(id); if (!b) buffers.set(id, b = new Float32Array(poseFloats)); return b; };

/** Everything of the show that moves, for this camera at second `t`. The boats go to `fleet` where it can draw them, else they are plain ones among the items. */
export function drawFleets(site: ColosseumSite, camera: SceneCamera, t: number, fleet?: DrawnFleet, cover = 0): TrafficItem[] {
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
  const people: { readonly hand: Hand; readonly at: HandAt; readonly foot: readonly [number, number, number]; readonly heading: number; readonly px: number }[] = [];
  for (const hand of HANDS) {
    const at = handAt(hand, t);
    if (!at) continue;
    let foot: readonly [number, number, number], heading: number;
    if (at.aboard) {
      const on = ships.get(at.aboard.ship);
      if (!on || water === undefined) continue;
      const { s } = on, row = hand.job === "row", own: Triple = row ? [benchAt(hand.n % HULL.oars) + SITS.x, SEAT - HIPS, at.aboard.at[2] * SITS.z] : [...at.aboard.at], [x, y, z] = aboard(own, s.list, s.sunk), c = Math.cos(s.heading), n = Math.sin(s.heading);
      foot = [s.u + x * c - z * n, s.v + x * n + z * c, water + y]; heading = s.heading + at.aboard.turn;
    } else { foot = at.at!; heading = at.heading!; }
    const px = seen(foot[0], foot[1], foot[2], 1);
    if (px >= SEEN_PX) people.push({ hand, at, foot, heading, px });
  }
  people.sort((a, b) => b.px - a.px).forEach(({ hand, at, foot, heading, px }, i) => {
    const look = lookOf(hand, at.doing === "jump" || at.doing === "swim" || at.doing === "climb"), seated = hand.job === "row" && !!at.aboard, on = at.aboard && ships.get(at.aboard.ship), ink = hand.job === "fight" ? FLEETS[SHIPS[hand.ship]!.fleet]! : look.ink, place = { at: site.put(foot[0], foot[1], foot[2]), turn: turnOf(heading), cabin: ships.size > 0 };
    const body = px >= JOINED_PX && i < JOINED_MAX ? crowdBody(look, seated ? "seated" : "standing", hand.n * 7 + hand.ship, seated ? TREAD : 0, () => true) : undefined;
    if (!body) {
      const low = at.doing === "swim" ? .95 : 0;
      items.push({ mesh: crowdFigure(seated ? "seated" : "standing", at.doing === "cheer" || at.doing === "fence" || at.doing === "jump" ? "cheer" : undefined), ...place, at: site.put(foot[0], foot[1], foot[2] - low), scale: PEOPLE_SCALE * look.scale, step: 0, ink, palette: look.palette });
      return;
    }
    const rest = restOf(body), scale = PEOPLE_SCALE * body.scale, unit = 1 / (M * scale);
    let grips: Triple[] | undefined, lean = 0;
    if (on && at.doing === "row") {
      // The hands on the oar: from the ship's measure into the rower's, who looks astern.
      const side = hand.n < HULL.oars ? -1 : 1, k = hand.n % HULL.oars, oar = on.oars[hand.n]!, hold = (d: number): Triple => { const p = alongOar(k, side, oar, d); return [(benchAt(k) + SITS.x - p[0]) * unit, (p[1] - SEAT + HIPS) * unit, (side * SITS.z - p[2]) * unit]; };
      if (oar.ahead > -.6) { grips = [hold(-.88), hold(-.6)].sort((a, b) => a[2] - b[2]); lean = .16 - Math.max(0, grips[0]![0] / unit - .14) * .85; }
    } else if (on && at.doing === "steer") grips = [-1, 1].map((side): Triple => [(HELM_GRIP.x - at.aboard!.at[0]) * unit, (HELM_GRIP.y - at.aboard!.at[1]) * unit, side * HELM_GRIP.z * unit]);
    const doing = at.doing === "row" && !grips ? "watch" : at.doing, pose = skinMatrices(rest, solvePose(rest, poseOf(rest, hand, doing, t, at.gone ?? 0, grips, lean)), bufferOf(hand.id));
    if (on) { const yaw = euler([0, 0, -at.aboard!.turn]), back = euler([0, 0, at.aboard!.turn]); tilted(pose, mul(back, mul(euler([0, on.s.list, 0]), yaw))); }
    items.push({ mesh: body.mesh, ...place, scale, step: 0, ink: look.ink, palette: look.palette, pose });
    if (hand.job === "fight" && at.doing !== "swim" || hand.job === "horn") items.push({ mesh: hand.job === "horn" ? kitOf(rest).horn : kitOf(rest).arms, ...place, scale, step: 0, ink: hand.job === "horn" ? white : ink, pose });
  });
  return items;
}
