import { detailedRobotParts } from "./robot-body.ts";
import { matesOf, restingPose, restPlaceOf, type FrameActing } from "./body-rest-acting.ts";
import { lookModel, lookPose, restingSize, type LookModel } from "./body-look-models.ts";
import { wornKey, wornLook, type WornLook } from "./worn-look.ts";
import type { FaceExpression, WornNow } from "../../core/index.ts";
import { blinking, bodyIdle, idleTickSeconds, packIdle, robotBodyMotion, type BodyActivity } from "../layout/index.ts";
import type { CityMesh, Posture } from "./city-mesh.ts";
import type { Palette, Point, RestTag, SceneCamera, RobotHardware, VehicleRig } from "../layout/index.ts";
import { rollingParts } from "./traffic-rig.ts";

// A robot drawn as a detailed body: a seated furnishing, or the rider or walker of a traffic item.
export interface RobotBody {
  id?: string | undefined;
  hardware: RobotHardware;
  posture: Posture;
  idle?: boolean | undefined;
  // A standing body's visible activity while it stays put.
  activity?: BodyActivity | undefined;
  at?: Point | undefined;
  scale?: number | undefined;
  heading?: number | undefined;
  ink?: readonly number[] | undefined;
  guide?: boolean | undefined;
  // A vehicle or mount drawn under a rider, without its own robot.
  carrierMesh?: CityMesh | undefined;
  // A body look other than the robot: its own models replace the robot's (body-look-models.ts).
  look?: LookModel | undefined;
  // What it rests on at home (home-place.ts), which its acting poses it for.
  rest?: RestTag | undefined;
}

// A seated agent rendered inside an open-cabin vehicle, with a lightweight mesh when distant.
export interface SeatedRider extends RobotBody {
  id: string;
  at: Point;
  scale: number;
  ink: readonly number[];
  fallbackMesh: CityMesh;
}

// A translucent glass/roof shell drawn over an open-cabin vehicle after its seated riders.
export interface BodyCanopy {
  mesh: CityMesh;
  alpha: number;
}

// A moving model the painters draw, and the body that replaces it when it is close enough.
export interface BodyTraffic {
  mesh: CityMesh;
  at: Point;
  scale: number;
  turn: readonly number[];
  step: number;
  ink: readonly number[];
  palette?: Palette | undefined;
  roomLight?: number | undefined;
  deformation?: readonly number[] | null | undefined;
  alpha?: number | undefined;
  id?: string | undefined;
  heading?: number | undefined;
  driver?: string | undefined;
  body?: RobotBody | undefined;
  riders?: readonly SeatedRider[] | undefined;
  canopy?: BodyCanopy | undefined;
  // A walker inside a building, where an umbrella stays furled.
  indoors?: boolean | undefined;
  // A vehicle's body on its springs, how far its wheels have rolled and how its rider pedals (traffic-rig.ts).
  rig?: VehicleRig | undefined;
  travel?: number | undefined;
  riderRig?: VehicleRig | undefined;
}

// One detailed part of a body, placed like a traffic item.
export interface BodyPart {
  mesh: CityMesh;
  id: string;
  at: Point;
  scale: number;
  turn: readonly number[];
  step: number;
  ink: readonly number[];
  palette?: Palette | undefined;
  roomLight?: number | undefined;
  deformation?: readonly number[] | undefined;
  alpha?: number | undefined;
  rig?: VehicleRig | undefined;
  // Its bone matrices, when the body is posed at rest (body-acting.ts).
  pose?: Float32Array | undefined;
}

// The detailed bodies of one model (the base floor, or a cutaway layer) and the figures they replace.
export interface BodySection {
  hidden: Set<string>;
  parts: BodyPart[];
  ids?: Set<string>;
}

export interface BodyFrame<K> {
  base?: BodySection;
  layers: Map<K, BodySection>;
  traffic?: (BodyTraffic | BodyPart)[];
  idleVisible: boolean;
}

export interface FrameLayer {
  mesh: CityMesh;
  alpha: number;
  first?: number;
  end?: number;
  hidden?: ReadonlySet<string>;
}

export interface FrameOverlay<L extends FrameLayer> {
  replaceAll?: boolean;
  layers: readonly L[];
  hidden?: ReadonlySet<string> | null;
  first?: number;
  end?: number;
}

// What a candidate reads from its item: a traffic item, or the seated body itself.
interface ItemFields {
  at: Point;
  scale: number;
  heading?: number | undefined;
  turn?: readonly number[] | undefined;
  step?: number | undefined;
  ink?: readonly number[] | undefined;
  roomLight?: number | undefined;
  driver?: string | undefined;
  id?: string | undefined;
  alpha?: number | undefined;
}

interface Candidate<K> {
  body: RobotBody;
  item: ItemFields;
  traffic: BodyTraffic | null;
  rider?: SeatedRider | undefined;
  layer: K | null;
  id: string;
  at: Point;
  scale: number;
  pixels: number;
  idle: boolean;
  selected: boolean;
  distance: number;
}

// CSS pixels. The camera already accounts for zoom and keeps device pixel ratio separate. Past `detailHeight` a body
// draws its near model; past `closeHeight` a look's closest one (a person's rounded body, hands and expressive face),
// for at most `closeBodies` of them, the largest first. The near and close models share their outline and joints, so
// the swap at that size changes only what is a few pixels across.
const detailHeight = 24;
// A real eye down a long street sees hundreds of people a few pixels tall, each its own model and so its own draw: under
// `standInHeight` they share one stand-in body of their look in their own colours, drawn together.
const standInHeight = 16;
export const closeHeight = 64, closeBodies = 24;
export const robotDetailBudget = Object.freeze({ instanced: Infinity, plain: 16, software: 4 });


// How many screen pixels a metre of a body at this projected point spans: a real eye sees each body at its own size, the
// focal length over its depth, not the view's one scale.
function bodyUnit(camera: Pick<SceneCamera, "scale" | "perspective">, p: { depth?: number | undefined }, scale: number): number {
  const eye = camera.perspective;
  return (eye ? eye.focal / Math.max(eye.near, -(p.depth ?? 0)) : camera.scale) * scale;
}

/** Whether a body this size at this place draws its near model (the painters' detail swap). */
export function drawnNear(camera: Pick<SceneCamera, "scale" | "perspective" | "project">, at: Point, scale: number): boolean {
  return bodyUnit(camera, camera.project(at), scale) * 1.2 >= detailHeight;
}

function inSection(mesh: CityMesh, id: string, layer: FrameLayer | undefined): boolean {
  if (!layer || (layer.first === undefined && layer.end === undefined)) return true;
  const first = layer.first ?? 0, end = layer.end ?? Infinity;
  return mesh.figures.get(id)?.some(([a, b]) => a < end && b > first) ?? false;
}

function priority<K>(a: Candidate<K>, b: Candidate<K>): number {
  return Number(b.selected) - Number(a.selected) || b.pixels - a.pixels || a.distance - b.distance ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

// What the frame's named agents wear (Clothing), when the live layer says.
function wornOf(motion: unknown): WornNow | undefined {
  if (!motion || typeof motion !== "object" || !("worn" in motion)) return undefined;
  const worn = motion.worn;
  return worn && typeof worn === "object" && "of" in worn && typeof worn.of === "function" && "rain" in worn && typeof worn.rain === "number"
    ? worn as WornNow : undefined;
}

// The garments a detailed body wears: its Clothing outfit, the umbrella up only for a walker out in the rain.
function dressOf<K>({ body, traffic, rider, id }: Candidate<K>, worn: WornNow | undefined): WornLook | undefined {
  const clothes = worn?.of(id);
  if (!clothes || !worn) return undefined;
  const look = wornLook(clothes, body.posture, !!traffic && !rider && !body.carrierMesh && !traffic.indoors, worn.rain);
  return wornKey(look) ? look : undefined;
}

// The face each body shows close up, when the live layer says (live-face.ts).
function faceOf(motion: unknown): ((id: string) => FaceExpression) | undefined {
  if (!motion || typeof motion !== "object" || !("face" in motion) || typeof motion.face !== "function") return undefined;
  const face = motion.face;
  return (id) => {
    const shown: unknown = face(id);
    return shown === "smiling" || shown === "worried" || shown === "talking" ? shown : "neutral";
  };
}

// The render tick of the frame's motion, when the viewer allows movement.
export function motionTick(motion: unknown): number | undefined {
  if (!motion || typeof motion !== "object") return undefined;
  if ("reducedMotion" in motion && motion.reducedMotion) return undefined;
  return "tick" in motion && typeof motion.tick === "number" ? motion.tick : undefined;
}

// The idle bodies' clock in seconds (body-idle.ts), when the viewer allows movement.
export function idleTime(motion: unknown, tick: number | undefined): number | undefined {
  if (tick === undefined) return undefined;
  return motion && typeof motion === "object" && "idle" in motion && typeof motion.idle === "number" ? motion.idle : tick * idleTickSeconds;
}

// Which way a body faces, as cos and sin.
function turnOf({ body, item }: { body: RobotBody; item: ItemFields }): readonly number[] {
  const heading = body.heading ?? item.heading ?? 0;
  return body.heading === undefined && item.turn ? item.turn : [Math.cos(heading), Math.sin(heading)];
}

function bodyParts<K>(candidate: Candidate<K>, tick: number | undefined, idleAt: number | undefined, outfits: CityMesh["outfits"], looks: CityMesh["looks"],
  dress: WornLook | undefined, face: FaceExpression | undefined, acting: FrameActing): BodyPart[] {
  const { body, item, idle, id, at, scale } = candidate;
  const heading = body.heading ?? item.heading ?? 0, turn = turnOf(candidate);
  const step = body.posture === "standing" ? item.step || 0 : 0;
  // A seated furnishing carries no look of its own; the scene's looks dress it by id.
  const profile = looks?.profile?.(id);
  const own = body.look ?? (looks && body === item ? lookModel(looks(id), id, lookPose(body.posture), false, undefined, profile) : undefined);
  // A dressed person wears its garments' parts in place of its own; other looks wear none.
  const look = own && dress && own.look === "person" ? lookModel("person", id, own.pose, own.child, dress, profile) ?? own : own;
  if (look) {
    const size = body.look ? scale : restingSize(look, scale), ink = body.look ? body.ink ?? item.ink ?? look.ink : look.ink;
    // An idle look lives on its own signals (body-idle.ts): one deformation shared by all its parts, its eyes shut mid-blink.
    const live = idleAt !== undefined && Number.isFinite(idleAt);
    const shown = face && look.face(face, live && blinking(id, idleAt)), meshes = face ? (shown ? [...look.close, shown] : look.close) : look.near;
    // A person at rest is posed by its acting, which moves all of it; anyone else lives on the idle signals.
    const place = look.look === "person" ? restPlaceOf(body.posture, body.rest, size) : undefined;
    const resting = place && restingPose(meshes[0]?.skin, id, place, live ? idleAt : 0, acting.mates.get(id), acting.talking, !face);
    const deformation = live && !resting ? packIdle(bodyIdle(look.look, id, look.pose, idleAt, !idle)) : undefined, pose = resting?.pose;
    const things = resting?.props.flatMap((prop) => look.prop(prop) ?? []) ?? [];
    return [...meshes, ...things].map((mesh): BodyPart => ({ mesh, id, at, scale: size, turn, step, ink, palette: look.palette,
      ...(item.roomLight ? { roomLight: item.roomLight } : {}), ...(deformation && { deformation }), ...(pose && { pose }) }));
  }
  const ink = body.ink ?? item.ink ?? [];
  const motion = idle && tick !== undefined && Number.isFinite(tick) ? robotBodyMotion(id, body.posture, tick, body.activity) : null;
  const gaze = motion?.headYaw ? [Math.cos(heading + motion.headYaw), Math.sin(heading + motion.headYaw)] : turn;
  return detailedRobotParts(body.hardware, body.posture, outfits?.get(id), Boolean(body.guide), dress).map((mesh, i): BodyPart =>
    ({ mesh, id, at, scale, turn: i && i < 5 ? gaze : turn, step, ink, ...(item.roomLight ? { roomLight: item.roomLight } : {}), deformation: motion?.deformation }));
}

// The bodies large enough on screen to draw their closest model, the largest first, at most `closeBodies`.
function closest<K>(candidates: readonly Candidate<K>[]): Set<Candidate<K>> {
  const large = candidates.filter((candidate) => candidate.pixels >= closeHeight);
  if (large.length > closeBodies) large.sort(priority).length = closeBodies;
  return new Set(large);
}

// Choose across moving agents and all visible floor sections before asking for any body geometry.
// The baked figure remains the distant shape and the pick target. Only its draw spans are replaced.
// A section is keyed by its overlay layer, or by the base mesh itself (also reached through `base`).
export function robotBodyFrame<L extends FrameLayer>(camera: Pick<SceneCamera, "scale" | "project" | "down" | "w" | "h" | "perspective">,
  mesh: CityMesh, overlay: FrameOverlay<L> | null | undefined, traffic: readonly BodyTraffic[] | undefined, limit: number,
  selectedId?: string | null, motion?: unknown): BodyFrame<L> {
  const candidates: Candidate<L | CityMesh>[] = [], layers = new Map<L | CityMesh, BodySection>();
  let base: BodySection | undefined, moving: Map<BodyTraffic, BodyPart[]> | undefined, detailedRiders: Map<SeatedRider, BodyPart[]> | undefined;
  let idleVisible = false;
  const worn = wornOf(motion);
  // How tall a body stands on the screen to a real eye, from its depth.
  const unitAt = (at: Point): number => camera.perspective
    ? camera.perspective.focal / Math.max(camera.perspective.near, -camera.project(at).depth) : camera.scale;
  const tiny = (at: Point, scale: number): boolean => {
    const eye = camera.perspective;
    return !!eye && eye.focal * scale * 1.44 < standInHeight * Math.max(eye.near, -camera.project(at).depth);
  };
  function consider(body: RobotBody, item: ItemFields, owner: BodyTraffic | null, layer: L | CityMesh | null, rider?: SeatedRider): void {
    const id = body.id ?? item.driver ?? item.id ?? "";
    const at = body.at ?? item.at, p = camera.project(at), scale = body.scale ?? item.scale;
    const unit = bodyUnit(camera, p, scale), pixels = unit * 1.2;
    if (pixels < detailHeight && !(rider && selectedId && id === selectedId)) return;
    const sleeping = body.posture === "sleeping";
    const height = (sleeping ? .5 : 1.44) * unit * camera.down[1], centerY = p.y + height / 2;
    const rx = (sleeping ? .92 : .62) * unit, ry = Math.abs(height) / 2 + rx * Math.hypot(camera.down[0], camera.down[2]);
    if (p.x + rx < 0 || p.x - rx > camera.w || centerY + ry < 0 || centerY - ry > camera.h) return;
    const idle = Boolean(layer || body.idle || sleeping);
    candidates.push({ body, item, traffic: owner, rider, layer, id, at, scale, pixels, idle, selected: id === selectedId,
      distance: (p.x - camera.w / 2) ** 2 + (centerY - camera.h / 2) ** 2 });
  }
  for (const item of traffic || []) {
    if (item.alpha === 0) continue;
    if (item.body) consider(item.body, item, item, null);
    if (item.riders?.length) for (const rider of item.riders) consider(rider, item, item, null, rider);
  }
  function considerFurnishings(part: CityMesh, layer?: L): void {
    if (!part.robotBodies.length) return;
    const hidden = layer?.hidden ?? overlay?.hidden;
    for (const body of part.robotBodies) {
      if (hidden?.has(body.id) || !inSection(part, body.id, layer)) continue;
      if (!layer && overlay) {
        const { first, end } = overlay;
        if (part.figures.get(body.id)?.every(([a, b]) => first !== undefined && end !== undefined && a >= first && b <= end)) continue;
      }
      consider(body, body, null, layer || part);
    }
  }
  if (!overlay?.replaceAll) considerFurnishings(mesh);
  for (const layer of overlay?.layers || []) if (layer.alpha > 0) considerFurnishings(layer.mesh, layer);
  if (candidates.length > limit) {
    candidates.sort(priority);
    candidates.length = limit;
  }
  const close = closest(candidates), face = faceOf(motion);
  const acting: FrameActing = { talking: (id) => face?.(id) === "talking",
    mates: matesOf(candidates.map(({ id, at, scale, body, item }) => ({ id, at, scale, turn: turnOf({ body, item }), posture: body.posture, rest: body.rest }))) };
  for (const candidate of candidates) {
    const { item, body, layer, rider } = candidate;
    const tick = motionTick(motion);
    const parts = bodyParts(candidate, tick, idleTime(motion, tick), mesh.outfits, mesh.looks, dressOf(candidate, worn),
      close.has(candidate) ? face?.(candidate.id) ?? "neutral" : undefined, acting);
    idleVisible ||= candidate.idle;
    if (candidate.traffic?.riderRig && body.posture === "riding") for (const part of parts) part.rig = candidate.traffic.riderRig;
    if (rider) {
      detailedRiders ??= new Map();
      if (item.alpha !== undefined) for (const part of parts) part.alpha = item.alpha;
      detailedRiders.set(rider, parts);
    } else if (candidate.traffic) {
      moving ??= new Map();
      const owner = candidate.traffic;
      if (body.carrierMesh) parts.unshift(...rollingParts({ ...item, id: candidate.id, step: item.step ?? 0, ink: item.ink ?? [],
        turn: item.turn ?? [], mesh: body.carrierMesh, rig: owner.rig, travel: owner.travel }, unitAt(item.at)));
      if (item.alpha !== undefined) for (const part of parts) part.alpha = item.alpha;
      moving.set(candidate.traffic, parts);
    } else if (layer) {
      let section = layers.get(layer);
      if (!section) {
        section = { hidden: new Set("mesh" in layer ? layer.hidden ?? overlay?.hidden : overlay?.hidden), parts: [] };
        layers.set(layer, section);
        if (layer === mesh) {
          base = section;
          section.ids = new Set();
        }
      }
      section.hidden.add(candidate.id);
      section.ids?.add(candidate.id);
      section.parts.push(...parts);
    }
  }
  // The painters look overlay layers up by layer object, so the map is typed by them alone.
  const keyed = layers as Map<L, BodySection>;
  const frame = { ...(base && { base }), layers: keyed, idleVisible };
  const hasVehicleExtras = !!traffic?.some(item => item.alpha !== 0 && (item.riders?.length || item.canopy || item.body?.look || item.travel !== undefined));
  if (!moving && !hasVehicleExtras) return { ...frame, ...(traffic && { traffic: traffic as BodyTraffic[] }) };
  const expanded: (BodyTraffic | BodyPart)[] = [];
  for (const item of traffic ?? []) {
    const parts = moving?.get(item);
    if (parts) {
      expanded.push(...parts);
      continue;
    }
    const look = item.body?.look;
    if (look) {
      // A body look draws its plain model and its parts at the same place, in its own colours.
      const far = !!camera.perspective && !item.body?.carrierMesh && tiny(item.at, item.scale);
      const dressed = { ...item, palette: look.palette, ...(far && { mesh: lookModel(look.look, "", look.pose, look.child)?.mid ?? item.mesh }) };
      expanded.push(dressed);
      if (!item.body?.carrierMesh) for (const mesh of look.parts) expanded.push({ ...dressed, mesh });
    } else expanded.push(...rollingParts(item, unitAt(item.at)));
    if (item.alpha === 0) continue;
    let focused = !!selectedId && (item.id === selectedId || item.driver === selectedId);
    if (item.riders?.length) {
      for (const rider of item.riders) {
        if (selectedId && rider.id === selectedId) focused = true;
        const detailed = detailedRiders?.get(rider);
        if (detailed) expanded.push(...detailed);
        else expanded.push({
          mesh: rider.fallbackMesh, id: rider.id, at: rider.at, scale: rider.scale,
          turn: rider.heading === undefined ? item.turn : [Math.cos(rider.heading), Math.sin(rider.heading)],
          step: 0, ink: rider.ink, ...(rider.look && { palette: rider.look.palette }), ...(item.alpha !== undefined && { alpha: item.alpha }),
        });
      }
    }
    if (item.canopy) {
      const alpha = (focused ? Math.min(item.canopy.alpha, .14) : item.canopy.alpha) * (item.alpha ?? 1);
      expanded.push({ mesh: item.canopy.mesh, id: (item.id ?? "vehicle") + "/canopy", at: item.at, scale: item.scale,
        turn: item.turn, step: 0, ink: item.ink, alpha });
    }
  }
  return { ...frame, traffic: expanded };
}

// Floor transitions can fade a moving agent. Opaque traffic needs only its normal batch.
export function drawTrafficOpacity<T extends { alpha?: number | undefined }>(traffic: readonly T[] | undefined,
  draw: (items: T[], alpha: number) => void): void {
  if (!traffic?.length) return;
  if (!traffic.some(item => (item.alpha ?? 1) < 1)) {
    draw([...traffic], 1);
    return;
  }
  const batches = new Map<number, T[]>();
  for (const item of traffic) {
    const alpha = item.alpha ?? 1;
    if (alpha <= 0) continue;
    let batch = batches.get(alpha);
    if (!batch) batches.set(alpha, batch = []);
    batch.push(item);
  }
  const opaque = batches.get(1);
  if (opaque) draw(opaque, 1);
  for (const [alpha, batch] of batches) if (alpha !== 1) draw(batch, alpha);
}
