// The top of a drawn body's head in the world, where its name stands: read from the very models and placement the
// painters draw, so it is centred over the head of any look in any pose (standing, seated, asleep, a child, a dog,
// a robot, a rider) and moves with the body's gait in the same frame.
import { readyBodyGeometry, startBodyPart } from "./body-build-budget.ts";
import { bodyIdle, packIdle, trafficPoint, type Point, type SceneCamera, type TrafficPlacement, type Vec3 } from "../layout/index.ts";
import type { CityMesh, SeatedBody } from "./city-mesh.ts";
import { lookModel, lookPose, restingSize, type LookModel } from "./body-look-models.ts";
import { detailedRobotParts } from "./robot-body.ts";
import { drawnNear, idleTime, motionTick } from "./robot-body-render.ts";
import type { LiveLooks } from "../../core/index.ts";

// How the head is found in a model's frame. Every model faces +X with its feet on y = 0: an upright body (a person,
// seated or standing, a robot, a rider on a vehicle) carries its head on top; a body longer than it is tall (asleep,
// or on four legs) carries it at its front end.
export type CrownAxis = "up" | "auto";
const upright = 0.15, front = 0.2, frontCap = 0.25, sampled = 32, longer = 1.3;
// The whole head of an upright body, as a camera sees its outline: the top of the body this deep, no wider round the
// cap's middle than this many times the cap's own reach (so the shoulders stay out).
const headDepth = 0.3, headReach = 1.6;

/** A head in a model's own frame: its cap (the top, where the name is centred) and its outline (every point of the
 *  head a camera may see highest on screen). */
export interface Crown { cap: readonly Point[]; outline: readonly Point[] }

const meshIds = new WeakMap<CityMesh, number>();
let nextMesh = 0;
const meshId = (mesh: CityMesh): number => {
  let id = meshIds.get(mesh);
  if (id === undefined) meshIds.set(mesh, id = nextMesh++);
  return id;
};
const crowns = new Map<string, Crown>();

/** A few points of the head's top and outline in the models' own frame, cached per set of models. */
export function modelCrown(meshes: readonly CityMesh[], axis: CrownAxis = "auto"): Crown {
  const key = axis + ":" + meshes.map(meshId).join(",");
  let crown = crowns.get(key);
  if (!crown) {
    startBodyPart();
    crown = headCap(meshes.flatMap((mesh) => mesh.faces.flatMap((face) => face.points)), axis);
    if (crowns.size > 4000) crowns.clear();
    crowns.set(key, crown);
  }
  return crown;
}

function headCap(points: readonly Point[], axis: CrownAxis): Crown {
  if (!points.length) return { cap: [[0, 0, 0]], outline: [[0, 0, 0]] };
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x = 0, y = 0] of points) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const tall = y1 - y0, long = x1 - x0;
  if (axis === "auto" && long > tall * longer) {
    const head = points.filter(([x = 0]) => x >= x1 - long * front), top = Math.max(...head.map(([, y = 0]) => y));
    return { cap: spread(head.filter(([, y = 0]) => y >= top - tall * frontCap)), outline: spread(head) };
  }
  const cap = points.filter(([, y = 0]) => y >= y1 - tall * upright);
  let cx0 = Infinity, cx1 = -Infinity, cz0 = Infinity, cz1 = -Infinity;
  for (const [x = 0, , z = 0] of cap) { cx0 = Math.min(cx0, x); cx1 = Math.max(cx1, x); cz0 = Math.min(cz0, z); cz1 = Math.max(cz1, z); }
  const mx = (cx0 + cx1) / 2, mz = (cz0 + cz1) / 2, reach = headReach * Math.max(cx1 - cx0, cz1 - cz0) / 2;
  const outline = points.filter(([x = 0, y = 0, z = 0]) => y >= y1 - tall * headDepth && Math.hypot(x - mx, z - mz) <= reach);
  return { cap: spread(cap), outline: spread(outline) };
}

// A spread of a part's points for its middle, plus its farthest point in each of many directions, so whichever way a
// camera looks at it, the point it sees highest is kept to within a hair.
const ways = [-2, -1, 0, 1, 2].flatMap((a) => [-2, -1, 0, 1, 2].flatMap((b) => [-2, -1, 0, 1, 2].map((c): Vec3 => [a, b, c])))
  .filter(([a, b, c]) => a || b || c);
function spread(points: readonly Point[]): readonly Point[] {
  if (!points.length) return [[0, 0, 0]];
  const step = Math.max(1, Math.floor(points.length / sampled)), pick = new Set(points.filter((_, i) => i % step === 0));
  const n = points.length, xs = new Float64Array(n), ys = new Float64Array(n), zs = new Float64Array(n);
  points.forEach(([x = 0, y = 0, z = 0], i) => { xs[i] = x; ys[i] = y; zs[i] = z; });
  // The first point farthest along each way, read from flat arrays: this runs over every corner of a near model.
  for (const [a, b, c] of ways) {
    let best = 0, most = xs[0]! * a + ys[0]! * b + zs[0]! * c;
    for (let i = 1; i < n; i++) {
      const along = xs[i]! * a + ys[i]! * b + zs[i]! * c;
      if (along > most) { most = along; best = i; }
    }
    pick.add(points[best]!);
  }
  return [...pick];
}

type Projects = Pick<SceneCamera, "project" | "down">;

/** Where a head stands once placed like a drawn body: over the middle of its cap, at its top. Seen by a camera, the top
 *  is where the head's outline ends on screen (looking down, the back of the head shows above its crown), so the anchor
 *  moves up the screen (against the camera's down, which works even looking straight down) to that height. */
export function placedCrown(crown: Crown, placement: TrafficPlacement, camera?: Projects): Vec3 {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity;
  for (const point of crown.cap) {
    const [x, y, z] = trafficPoint(point, placement);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); top = Math.max(top, y);
  }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (!camera) return [cx, top, cz];
  let seen = Infinity;
  for (const point of crown.outline) seen = Math.min(seen, camera.project(trafficPoint(point, placement)).y);
  const [dx, dy, dz] = camera.down, at = camera.project([cx, top, cz]).y, above = camera.project([cx - dx, top - dy, cz - dz]).y;
  const lift = above < at && seen < at ? (seen - at) / (above - at) : 0;
  return [cx - dx * lift, top - dy * lift, cz - dz * lift];
}

// A drawn moving item as the painters place it (traffic-models.ts): its plain model, a look's parts on top of it,
// and the riders seated in an open cabin.
export interface CrownTraffic extends TrafficPlacement {
  id?: string | undefined;
  mode?: string | undefined;
  mesh: CityMesh;
  driver?: string | undefined;
  heading?: number | undefined;
  body?: { id?: string | undefined; look?: LookModel | undefined; carrierMesh?: CityMesh | undefined; idle?: boolean | undefined;
    posture?: string | undefined; calm?: boolean | undefined } | undefined;
  riders?: readonly { id: string; at: Point; scale: number; heading?: number | undefined; fallbackMesh: CityMesh }[] | undefined;
}

const turnOf = (heading: number): [number, number] => [Math.cos(heading), Math.sin(heading)];

/** The crown of each named body drawn this frame, by id: walkers and riders in the traffic, and the figures seated or
 *  asleep in the open floors (`floors`), dressed by the scene's looks and bent by the frame's idle motion as the painters
 *  bend them (robot-body-render.ts). Built on first ask, so a frame nobody names costs nothing. */
export function bodyCrowns(traffic: readonly CrownTraffic[], floors: readonly CityMesh[], looks: LiveLooks | undefined, motion?: unknown,
  camera?: Projects & Pick<SceneCamera, "scale" | "perspective">): (id: string) => Vec3 | undefined {
  const idleAt = idleTime(motion, motionTick(motion));
  // A look's idle bend (breathing, a slump, a glance), shared by all its parts, as bodyParts gives it.
  const bend = (look: LookModel, id: string, idle: boolean, calm?: boolean): Pick<TrafficPlacement, "deformation"> =>
    idleAt !== undefined && Number.isFinite(idleAt) ? { deformation: packIdle(bodyIdle(look.look, id, look.pose, idleAt, !idle, calm)) } : {};
  // A look draws its near model close by (robot-body-render.ts), whose head is truer to life than the plain one's.
  const shape = (look: LookModel, at: Point, scale: number): readonly CityMesh[] =>
    camera && drawnNear(camera, at, scale) ? look.near : [look.mid, ...look.parts];
  // Who is where, found on first ask: the item a walker or driver is drawn by, a rider in a cabin, a figure on a floor.
  // Kept as the things themselves, not a closure each, since a crowd puts thousands of bodies in every frame.
  type Rider = NonNullable<CrownTraffic["riders"]>[number];
  type Found = { item: CrownTraffic } | { rider: Rider; turn: readonly number[] } | { seated: SeatedBody; floor: CityMesh };
  let index: Map<string, CrownTraffic | Found> | undefined;
  const build = (): Map<string, CrownTraffic | Found> => {
    const found = new Map<string, CrownTraffic | Found>();
    for (const item of traffic) {
      const own = item.body?.id ?? (item.mode === "walk" ? item.id : item.driver);
      if (own && !found.has(own)) found.set(own, item);
      if (item.riders) for (const rider of item.riders) if (!found.has(rider.id))
        found.set(rider.id, { rider, turn: rider.heading === undefined ? item.turn : turnOf(rider.heading) });
    }
    for (const floor of floors) for (const body of floor.robotBodies) if (!found.has(body.id)) found.set(body.id, { seated: body, floor });
    return found;
  };
  const ownCrown = (item: CrownTraffic, own: string): Vec3 => {
    const look = item.body?.look, carried = !!item.body?.carrierMesh || item.mode !== "walk";
    const idle = !!item.body?.idle || item.body?.posture === "sleeping";
    return look && !carried
      ? placedCrown(modelCrown(shape(look, item.at, item.scale)), { ...item, ...bend(look, own, idle, item.body?.calm) }, camera)
      : placedCrown(modelCrown([item.mesh], carried ? "up" : "auto"), item, camera);
  };
  // A figure seated or asleep at its place, drawn as its look fitted to the furniture or as today's robot.
  const seatedCrown = (body: SeatedBody, floor: CityMesh): Vec3 => {
    const placement = { at: body.at, turn: turnOf(body.heading), step: 0 };
    const look = looks && lookModel(looks(body.id), body.id, lookPose(body.posture), false, undefined, looks.profile?.(body.id));
    if (look) return placedCrown(modelCrown(shape(look, body.at, body.scale)),
      { ...placement, mesh: look.mid, scale: restingSize(look, body.scale), ...bend(look, body.id, true) }, camera);
    // The robot the painter draws at this size: its close model only once it may be close, so a floor of small seated
    // robots reads the far parts already built for drawing instead of building close ones for their names alone.
    const close = !camera || drawnNear(camera, body.at, body.scale, true);
    const parts = detailedRobotParts(body.hardware, body.posture, floor.outfits?.get(body.id), false, undefined, close);
    return placedCrown(modelCrown(parts, body.posture === "sleeping" ? "auto" : "up"), { ...placement, scale: body.scale }, camera);
  };
  return (id) => readyBodyGeometry(() => {
    const at = (index ??= build()).get(id);
    if (!at) return undefined;
    if ("rider" in at) return placedCrown(modelCrown([at.rider.fallbackMesh], "up"), { at: at.rider.at, scale: at.rider.scale, turn: at.turn, step: 0 }, camera);
    if ("seated" in at) return seatedCrown(at.seated, at.floor);
    return ownCrown("item" in at ? at.item : at, id);
  });
}
