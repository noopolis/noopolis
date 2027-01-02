import { PeriodOutfits } from "@noopolis/model";
import { addCovers } from "./bed-cover.ts";
import { inDrawnHand, legsOut, sleeperMatrices } from "../layout/index.ts";
import { distantPerson } from "./look-person-distant.ts";
import { readyBodyGeometry } from "./body-build-budget.ts";
import { detailedRobotParts } from "./robot-body.ts";
import { boardStance, gesturesOf, matesOf, restingPose, restPlaceOf, type FrameActing } from "./body-rest-acting.ts";
import { lookModel, lookPose, restingSize, type LookModel } from "./body-look-models.ts";
import { buildBudget, withinBuildBudget } from "./look-kit.ts";
import { momentLook, withPeriodLook, wornKey, wornLook, type WornLook } from "./worn-look.ts";
import type { FaceExpression, ProfileLook, WornNow } from "../../core/index.ts";
import { blinking, bodyIdle, bone, idleTickSeconds, MODEL_PER_METRE, packIdle, restLegLength, robotBodyMotion, seatSurfaces } from "../layout/index.ts";
import type { CityMesh } from "./city-mesh.ts";
import { isPhoneScreen, type PersonCharacterDraw, type PhoneScreen, type Point, type SceneCamera, type SeatSurfaces, type SitMotion } from "../layout/index.ts";
import type { BodyPart, BodyTraffic, RobotBody, SeatedRider } from "./body-parts.ts";
import { rollingParts } from "./traffic-rig.ts";
import { crowdStride, peopleMotion } from "./people-motion.ts";
import { appendPassengers, cabinDetailHeight } from "./cabin-riders.ts";

export type { BodyCanopy, BodyPart, BodyTraffic, RobotBody, SeatedRider } from "./body-parts.ts";

// The detailed bodies of one model (the base floor, or a cutaway layer) and the figures they replace.
export interface BodySection { hidden: Set<string>; parts: BodyPart[]; ids?: Set<string>; }

export interface BodyFrame<K> {
  base?: BodySection;
  layers: Map<K, BodySection>;
  traffic?: (BodyTraffic | BodyPart)[];
  idleVisible: boolean;
  // Bodies drawn plainer this frame while their detailed parts wait for a later frame's build budget.
  pending: boolean;
  // What each body posed doing something at home was drawn doing this frame, by body id: the act ("applaud"), its
  // height on screen in CSS pixels, where it stands in the scene and the way it faces there (x, z).
  acts: Map<string, { act: string; pixels: number; at: Point; facing: readonly number[] }>;
}

export interface FrameLayer { mesh: CityMesh; alpha: number; first?: number; end?: number; hidden?: ReadonlySet<string>; }

export interface FrameOverlay<L extends FrameLayer> {
  replaceAll?: boolean; layers: readonly L[]; hidden?: ReadonlySet<string> | null; first?: number; end?: number;
}

type ItemFields = Pick<BodyTraffic, "at" | "scale"> & Partial<Pick<BodyTraffic, "heading" | "turn" | "step" | "ink" | "roomLight" | "driver" | "id" | "alpha">>;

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

// CSS pixels. Past `detailHeight` a body draws its near model; past `closeHeight` its closest one (at most `closeBodies`).
const detailHeight = 24, standInHeight = 16, closeHeight = 64, closeBodies = 24;
// A person's head at 64 px is only seven pixels tall. Reserve sculpted lids, flyaways and fingers
// for the foreground. The selected person and speakers keep their expressions at conversation distance.
export const portraitHeight = 144, portraitLimit = 6;
export const robotDetailBudget = Object.freeze({ instanced: Infinity, plain: 16, software: 4 });
// Milliseconds a drawn frame spends building body parts it has not drawn before (look-kit.ts withinBuildBudget);
// the rest wait for later frames. Without a budget (stills, tests) a frame builds all it needs.
export const bodyBuildBudget = 3;

// How many screen pixels a metre of a body at this projected point spans: a real eye sees each body at its own size, the
// focal length over its depth, not the view's one scale.
function bodyUnit(camera: Pick<SceneCamera, "scale" | "perspective">, p: { depth?: number | undefined }, scale: number): number {
  const eye = camera.perspective;
  return (eye ? eye.focal / Math.max(eye.near, -(p.depth ?? 0)) : camera.scale) * scale;
}

/** Whether a body this size at this place draws its near model (the painters' detail swap), or (`close`) may draw its
 *  closest one. */
export function drawnNear(camera: Pick<SceneCamera, "scale" | "perspective" | "project">, at: Point, scale: number, close = false): boolean {
  return bodyUnit(camera, camera.project(at), scale) * 1.2 >= (close ? closeHeight : detailHeight);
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

// The garments a detailed body wears: its Clothing outfit, the umbrella up only for a walker out in the rain, and what
// its moment adds (a tray, or coat and bag put by indoors). A furnished body sits or works in a room (city-interiors.ts),
// so it is always indoors; a walker is when its pose says.
function dressOf<K>({ body, traffic, rider, id }: Candidate<K>, worn: WornNow | undefined): WornLook | undefined {
  const clothes = worn?.of(id), moment = momentLook(body.tray, traffic ? !!traffic.indoors : !rider, body.posture);
  const look = clothes && worn ? { ...wornLook(clothes, body.posture, !!traffic && !rider && !body.carrierMesh && !traffic.indoors, worn.rain), ...moment } : moment;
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

// What each person's phone shows, when the frame's motion knows (phone-screen.ts).
function phoneOf(motion: unknown): ((id: string) => PhoneScreen | undefined) | undefined {
  if (!motion || typeof motion !== "object" || !("phone" in motion) || typeof motion.phone !== "function") return undefined;
  const phone = motion.phone;
  return (id) => {
    const shown: unknown = phone(id);
    return isPhoneScreen(shown) ? shown : undefined;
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

// Sitting down or standing up in the seated look's frame (+X ahead, +Z its right, its units): settled, stand, facing.
function sitIn(sit: SitMotion, at: Point, heading: number, size: number): Pick<SeatSurfaces, "settled" | "stand" | "facing" | "roll"> {
  const c = Math.cos(heading), s = Math.sin(heading), dx = sit.stand[0] - at[0]!, dz = sit.stand[2] - at[2]!, turn = sit.facing - heading;
  return { settled: sit.settled, stand: [(dx * c + dz * s) / size, 0, (dz * c - dx * s) / size], facing: [Math.cos(turn), 0, Math.sin(turn)], ...(sit.roll !== undefined && { roll: sit.roll }) };
}

// Which way a body faces, as cos and sin.
function turnOf({ body, item }: { body: RobotBody; item: ItemFields }): readonly number[] {
  const heading = body.heading ?? item.heading ?? 0;
  return body.heading === undefined && item.turn ? item.turn : [Math.cos(heading), Math.sin(heading)];
}

// A person's standing size at this body's scale: when the look is already baked into `scale` (`body.look`), divide it
// out first; when `scale` is the robot's scale (furnished bodies), multiply by `standing.scale` directly so seated
// adults stay the same height as when standing.
const standingScale = (look: LookModel, standing: LookModel, scale: number, size: number, hasLook: boolean): number =>
  look.pose === "standing" ? size : (hasLook ? scale / look.scale : scale) * standing.scale;

// A person's standing leg (hip to knee to ankle) in units of the look drawn at `size`: what sizes the character that
// replaces it, so it is the same height sitting, standing and asleep. A bed draws the standing model at its own size.
function standingLegs(look: LookModel, id: string, scale: number, size: number, bed: boolean, profile: ProfileLook | undefined, hasLook: boolean): number | undefined {
  const standing = look.pose === "standing" ? look : lookModel("person", id, "standing", look.child, undefined, profile);
  return standing?.frame && restLegLength(standing.frame.skin.rest) * (bed ? 1 : standingScale(look, standing, scale, size, hasLook) / size);
}

// The standing look a seated person sits down from or stands up to, posed as it stands still.
function standingDraw(look: LookModel, id: string, scale: number, size: number, profile: ProfileLook | undefined, time: number, hasLook: boolean, idle = false): PersonCharacterDraw["standing"] {
  const standing = lookModel("person", id, "standing", look.child, undefined, profile), frame = standing?.frame;
  return standing && frame ? { rest: frame.skin.rest, pose: peopleMotion(frame.skin, 0, 0, idle ? bodyIdle("person", id, "standing", time, true) : [], frame.carry ?? {}, false, time), ratio: standingScale(look, standing, scale, size, hasLook) / size } : undefined;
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
  const period = outfits instanceof PeriodOutfits ? outfits.get(id) : undefined;
  const fullDress = withPeriodLook(dress, period);
  const bed = own?.look === "person" && body.bed;
  const look = bed ? lookModel("person", id, "standing", own.child, { settled: "bed", top: "shirt", legs: "trousers" }, profile)
    : own && fullDress && own.look === "person" ? lookModel("person", id, own.pose, own.child, fullDress, profile) ?? own : own;
  if (look) {
    const size = bed ? scale * look.scale : body.look ? scale : restingSize(look, scale), ink = body.look ? body.ink ?? item.ink ?? look.ink : look.ink;
    // An idle look lives on its own signals (body-idle.ts): one deformation shared by all its parts, its eyes shut mid-blink.
    const live = idleAt !== undefined && Number.isFinite(idleAt);
    const speech = bed ? undefined : acting.speech?.get(id);
    const shown = face && look.face(bed ? "neutral" : speech ? "talking" : face, bed && bed.exit < .065 || live && blinking(id, idleAt));
    // Keep idle poses active in the crowd. Only the closest animals need subdivided skins and the coat atlas.
    const crowd = !face && !candidate.selected && (look.look === "dog" || look.look === "cat" || look.look === "horse");
    const meshes = crowd ? [look.mid] : face ? (shown ? [...look.close, shown] : look.close) : look.near;
    // A person at rest is posed by its acting, which moves all of it; anyone else lives on the idle signals.
    const gesture = look.look === "person" && !bed ? acting.gesture?.(id, size) : undefined;
    const place = look.look === "person" ? restPlaceOf(body.posture, body.rest, size) ?? (gesture && idle && body.posture === "standing" ? { kind: "stand" as const } : undefined) : undefined;
    const actPlace = body.rest?.kind === "transit" && body.rest.floor && body.posture === "seated" ? restPlaceOf(body.posture, body.rest, body.rest.floor / .365) : place;
    const resting = bed && meshes[0]?.skin ? { pose: sleeperMatrices(meshes[0].skin, bed, size, live ? idleAt : 0, scale), props: [] }
      : actPlace && restingPose(meshes[0]?.skin, id, actPlace, live ? idleAt : 0, acting.mates.get(id), acting.talking, !face, acting.speech, gesture);
    const skin = meshes[0]?.skin;
    const carry = !resting && skin?.buffer && skin.rest.kind === "standing" ? look.carry : undefined;
    const talking = live && !!carry && acting.talking(id);
    const stride = carry && skin && !idle && !talking && !face && candidate.pixels < closeHeight
      ? crowdStride(skin, step, body.passing ?? 0, carry) : undefined;
    const signals = live && !resting && !stride ? bodyIdle(look.look, id, look.pose, idleAt, !idle || body.waiting || body.rest?.kind === "transit") : undefined;
    const pose = resting?.pose ?? stride ?? (skin && carry
      ? peopleMotion(skin, step, body.passing ?? 0, signals ?? [], carry, talking, idleAt, speech?.gesture) : undefined);
    if (pose && speech && face && skin?.buffer) {
      const jaw = bone.jaw * 12;
      for (let row = jaw; row < jaw + 12; row += 4)
        pose[row + 3] = pose[row + 3]! - speech.jaw * (.0013 * pose[row]! + .0065 * pose[row + 1]!);
    }
    const deformation = signals && !pose ? packIdle(signals) : undefined;
    const things = resting?.props.flatMap((prop) => look.prop(prop, prop === "phone" || prop === "meme" ? acting.phone?.(id) : undefined) ?? []) ?? [];
    // A person who wears an authored character is drawn as it once it is in; the props stay the look's.
    const worn = look.look === "person" ? looks?.character?.(id) : undefined;
    const custom = worn ? looks?.custom?.(id) : undefined;
    const grip = place?.kind === "stove" ? "cook" as const : place?.act === "freshen" || place?.act === "wash" ? "wash" as const : undefined;
    const holdL = place?.act !== "call" && !!resting?.props.some((p) => p === "controller" || p === "phone" || p === "book" || p === "dish" || p === "laptop" || p === "mixer" || p === "saucepan" || p === "pot"), thingL = !!resting?.props.includes("thing-left");
    const holdR = Boolean(body.tray) || holdL || !!resting?.props.some((p) => p === "phone" || p === "meme" || p === "cup" || p === "flask" || p === "fork" || p === "spoon" || p === "thing");
    const held: readonly [boolean, boolean] | undefined = holdL || holdR || thingL ? [holdL || thingL, holdR] : undefined;
    // A transit rider's fallback is scaled to its baked sitting bounds. An articulated passenger bends
    // at its own standing size in carriage metres, independent of the fallback mesh and seat height.
    const fitted = candidate.rider?.rest?.kind === "transit" && candidate.traffic ? candidate.traffic.scale * look.scale / MODEL_PER_METRE : scale;
    const character: PersonCharacterDraw | undefined = worn && skin ? { character: worn, ...(custom && { custom }), id, rest: skin.rest, measures: skin.measures, pose,
      ...(place && resting && skin.rest.kind === "seated" && { surfaces: { ...seatSurfaces(skin.rest, place), ...(body.sit && sitIn(body.sit, at, heading, size)) } }),
      ...(place && resting && body.sit && body.sit.settled < 1 && { standing: standingDraw(look, id, fitted, size, profile, live ? idleAt : 0, !!body.look, live) }),
      legs: standingLegs(look, id, fitted, size, !!bed, profile, !!body.look) ?? restLegLength(skin.rest),
      time: live ? idleAt : 0, ...(bed && { legsShown: legsOut(bed) }), blink: bed ? bed.exit < .065 : live && blinking(id, idleAt), talk: speech?.jaw ?? 0, ...(grip && { grip }), ...(held && { held }) } : undefined;
    return [...meshes, ...things].map((mesh, i): BodyPart => ({ mesh, id, at, scale: size, turn, step: pose ? 0 : step, ink, palette: look.palette,
      ...(item.roomLight ? { roomLight: item.roomLight } : {}), ...(deformation && { deformation }), ...(pose && { pose: i < meshes.length || !worn ? pose : inDrawnHand(id, pose, mesh.skin?.bone, skin!.rest) }),
      ...(character && i < meshes.length && { character }) }));
  }
  const ink = body.ink ?? item.ink ?? [], motion = idle && tick !== undefined && Number.isFinite(tick) ? robotBodyMotion(id, body.posture, tick, body.activity) : null;
  const gaze = motion?.headYaw ? [Math.cos(heading + motion.headYaw), Math.sin(heading + motion.headYaw)] : turn;
  const relaxed = body.posture === "seated" && (body.rest?.kind === "transit" || body.rest?.kind === "sofa");
  return detailedRobotParts(body.hardware, body.posture, outfits?.get(id), Boolean(body.guide), dress, !!face, body.sit?.bend, relaxed).map((mesh, i): BodyPart =>
    ({ mesh, id, at, scale, turn: i && i < 5 ? gaze : turn, step, ink, ...(item.roomLight ? { roomLight: item.roomLight } : {}), deformation: motion?.deformation }));
}

function closest<K>(candidates: readonly Candidate<K>[], speech: FrameActing["speech"]): Set<Candidate<K>> {
  const close = new Set<Candidate<K>>(), portraits: Candidate<K>[] = [], other: Candidate<K>[] = [];
  for (const candidate of candidates) {
    if (candidate.pixels < closeHeight) continue;
    if (candidate.body.look?.look !== "person") other.push(candidate);
    else if (candidate.selected || speech?.has(candidate.id)) close.add(candidate);
    else if (candidate.pixels >= portraitHeight || candidate.rider?.rest?.kind === "transit") portraits.push(candidate);
  }
  if (portraits.length > portraitLimit) portraits.sort(priority).length = portraitLimit;
  for (const candidate of portraits) close.add(candidate);
  const remaining = Math.max(0, closeBodies - close.size);
  if (other.length > remaining) other.sort(priority).length = remaining;
  for (const candidate of other) close.add(candidate);
  return close;
}

// Choose across moving agents and all visible floor sections before asking for any body geometry.
// The baked figure remains the distant shape and the pick target. Only its draw spans are replaced.
// A section is keyed by its overlay layer, or by the base mesh itself (also reached through `base`).
export function robotBodyFrame<L extends FrameLayer>(camera: Pick<SceneCamera, "scale" | "project" | "down" | "w" | "h" | "perspective">,
  mesh: CityMesh, overlay: FrameOverlay<L> | null | undefined, traffic: readonly BodyTraffic[] | undefined, limit: number,
  selectedId?: string | null, motion?: unknown, budget = Infinity): BodyFrame<L> {
  const candidates: Candidate<L | CityMesh>[] = [], layers = new Map<L | CityMesh, BodySection>();
  let base: BodySection | undefined, moving: Map<BodyTraffic, BodyPart[]> | undefined, detailedRiders: Map<SeatedRider, BodyPart[]> | undefined;
  let idleVisible = false, covered = false;
  const worn = wornOf(motion);
  // How tall a body stands on the screen to a real eye, from its depth.
  const unitAt = (at: Point): number => camera.perspective
    ? camera.perspective.focal / Math.max(camera.perspective.near, -camera.project(at).depth) : camera.scale;
  const tiny = (at: Point, scale: number): boolean => {
    const eye = camera.perspective;
    return eye ? eye.focal * scale * 1.44 < standInHeight * Math.max(eye.near, -camera.project(at).depth)
      : camera.scale * scale * 1.2 < standInHeight;
  };
  function consider(body: RobotBody, item: ItemFields, owner: BodyTraffic | null, layer: L | CityMesh | null, rider?: SeatedRider): void {
    const id = body.id ?? item.driver ?? item.id ?? "";
    const at = body.at ?? item.at, origin = camera.project(at), scale = body.scale ?? item.scale;
    const p = camera.perspective && body.rest?.kind === "stove" && !Number.isFinite(origin.depth)
      ? camera.project(boardStance(at, turnOf({ body, item }), scale)) : origin;
    const unit = bodyUnit(camera, p, scale), pixels = unit * 1.2;
    const threshold = rider && owner?.canopy?.mesh.surfaceData && rider.rest?.kind !== "transit" ? cabinDetailHeight : detailHeight;
    if (pixels < threshold && !body.bed && !(rider && selectedId && id === selectedId)) return;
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
    if (item.body?.bed) covered = true;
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
  // The largest first: they are the first built when the frame's build budget runs short.
  candidates.sort(priority);
  if (candidates.length > limit) candidates.length = limit;
  const speech: FrameActing["speech"] = motion && typeof motion === "object" && "speech" in motion && motion.speech instanceof Map
    ? motion.speech : undefined;
  const close = closest(candidates, speech), face = faceOf(motion);
  const sofas = candidates.filter(c => c.body.rest?.kind === "sofa");
  const acting: FrameActing = { speech, phone: phoneOf(motion), talking: (id) => speech ? speech.has(id) : face?.(id) === "talking", gesture: gesturesOf(motion, candidates.map(c => ({ id: c.id, at: c.at, turn: turnOf(c) }))),
    mates: matesOf(sofas.map(({ id, at, scale, body, item }) => ({ id, at, scale, turn: turnOf({ body, item }), posture: body.posture, rest: body.rest }))) };
  const tick = motionTick(motion), idleAt = idleTime(motion, tick), frameBudget = buildBudget(budget);
  let pending = false;
  const acts: BodyFrame<L>["acts"] = new Map();
  for (const candidate of candidates) {
    const { item, body, layer, rider } = candidate;
    const raw = (shown?: FaceExpression): BodyPart[] => bodyParts(candidate, tick, idleAt, mesh.outfits, mesh.looks, dressOf(candidate, worn), shown, acting);
    const build = (shown?: FaceExpression): BodyPart[] | undefined => readyBodyGeometry(() => withinBuildBudget(frameBudget, () => raw(shown)));
    // A close body whose parts are not built yet shows its near model meanwhile, never its box fallback. Someone who
    // wears an authored character is always drawn as it: the box fallback would be another person.
    const shown = close.has(candidate) ? face?.(candidate.id) ?? "neutral" : undefined;
    let parts = build(shown);
    if (!parts) {
      pending = true;
      parts = (shown ? build() : undefined) ?? (body.look?.look === "person" && (candidate.pixels >= closeHeight || mesh.looks?.character?.(candidate.id)) ? raw() : undefined);
      if (!parts) continue;
    }
    idleVisible ||= candidate.idle;
    if (body.rest?.act) acts.set(candidate.id, { act: body.rest.act, pixels: candidate.pixels, at: candidate.at, facing: turnOf(candidate) });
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
  const frame = { ...(base && { base }), layers: keyed, idleVisible, pending, acts };
  const hasVehicleExtras = !!traffic?.some(item => item.alpha !== 0 && (item.riders?.length || item.canopy || item.body?.look || item.body?.bed || item.travel !== undefined));
  if (!moving && !hasVehicleExtras) return { ...frame, ...(traffic && { traffic: traffic as BodyTraffic[] }) };
  const expanded: (BodyTraffic | BodyPart)[] = [];
  for (const item of traffic ?? []) {
    const parts = moving?.get(item);
    if (parts) { expanded.push(...parts); continue; }
    const look = item.body?.look;
    if (look) {
      // A body look draws its plain model and its parts at the same place, in its own colours: only what painters read.
      const small = !item.body?.carrierMesh && tiny(item.at, item.scale);
      const plain = (mesh: BodyPart["mesh"]): BodyPart => ({ mesh, id: item.id ?? "", at: item.at, scale: item.scale, turn: item.turn, step: item.step, ink: item.ink,
        palette: look.palette, roomLight: item.roomLight, deformation: item.deformation ?? undefined, alpha: item.alpha, rig: item.rig });
      if ((small || item.body?.distant) && limit > 0 && look.look === "person" && look.pose === "standing" && item.id !== selectedId && !item.riders && !item.canopy) {
        expanded.push(plain(distantPerson(look.child)));
        continue;
      }
      const farMesh = camera.perspective && small && !(mesh.outfits instanceof PeriodOutfits)
        ? lookModel(look.look, "", look.pose, look.child)?.mid : undefined;
      const dressed = plain(farMesh ?? item.mesh);
      expanded.push(dressed);
      if (!item.body?.carrierMesh) for (const mesh of look.parts) expanded.push({ ...dressed, mesh });
    } else expanded.push(...rollingParts(item, unitAt(item.at)));
    if (item.alpha === 0) continue;
    if (item.riders?.length || item.canopy) appendPassengers(expanded, item, detailedRiders, unitAt, selectedId);
  }
  if (covered && traffic) addCovers(expanded, traffic, idleAt ?? 0);
  return { ...frame, traffic: expanded };
}
