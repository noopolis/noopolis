// The model of a body look for one body: which variant its id wears (a person's age, build and dress, a dog's breed),
// its paint, its size against today's robot and its two levels of detail. The robot look has none: it keeps
// today's robot models. Looks only: the same id always draws the same body, and nothing here moves it.
import type { BodyLookId, BodyLookOf } from "@noopolis/model";
import { cityMesh, materialRgb, type CityMesh } from "./city-mesh.ts";
import { catTune, metres, gaitKinds, robotSeatHeight, type BodyGait, type Palette, type PhoneScreen, type Prop } from "../layout/index.ts";
import { finishLookMesh, horseCoats, idHash, lookMesh, paletteOf, pickOf, pigeonGreys, robotPaints, type LookDraw, type MeshSink } from "./look-kit.ts";
import { personModel, type PersonPose } from "./look-people.ts";
import type { Carry } from "./people-motion.ts";
import type { PersonFrame } from "./look-authored-skin.ts";
import { wornKey, type WornLook } from "./worn-look.ts";
import type { FaceExpression, ProfileLook } from "../../core/index.ts";
import type { Coat } from "./body-glb-pets.ts";
import { coffeeBot, deliveryBot, drone, robotDog, vacuumBot } from "./look-robots.ts";
import { android, androidSeat, hexapod, patrolBot, tinBot, tinSeat } from "./look-robots-2.ts";
import { counterBot } from "./look-counter-bot.ts";
import { duck, gull, horse, pigeon } from "./look-animals.ts";
import { catCoat, catCoats, catLegs, catMarking, catScale, dogBreeds, dogCoat, dogLegs, dogMarking, dogScale, drawCat, drawDog, horseLegs, horseScale,
  type PetPose } from "./look-pets.ts";
import { authoredAnimal } from "./look-authored.ts";
import { bodyModelsVersion, loadedBodyModels } from "./body-models.ts";
import { creatureLook } from "./creature-parts.ts";
import { fitRest, remapped, restPlaced, type Rest, type RestFit, type RestPlace } from "./look-rest.ts";

export type { BodyLookOf };
export type LookPose = PersonPose;

export interface LookModel {
  // A person's skeleton and what it carries, known without building a mesh; undefined for other looks.
  readonly frame: PersonFrame | undefined;
  readonly carry?: Carry | undefined;
  look: BodyLookId;
  // Standing, or resting on the robot's seat or bed: a resting model is fitted to that furniture at `scale`.
  pose: LookPose;
  // The plain body, drawn from afar and by the crowd.
  mid: CityMesh;
  // More plain parts drawn at the body's place (a person's head, hair, hat and bag), each shared across the crowd.
  parts: readonly CityMesh[];
  // The parts drawn near, in place of the plain ones.
  readonly near: readonly CityMesh[];
  // The parts drawn closest (a person's rounded body, hands and head), and the face it shows there in an expression.
  readonly close: readonly CityMesh[];
  face(expression: FaceExpression, shut?: boolean): CityMesh | undefined;
  // A person's things at rest (look-person-props.ts), a phone showing `screen`; undefined for other looks.
  prop(prop: Prop, screen?: PhoneScreen): CityMesh | undefined;
  ink: readonly [number, number, number];
  // The body's own colours (look-palette.ts): a person's skin, hair, clothes and shoes; a pet's markings.
  palette: Palette;
  // Size against today's robot, on top of the body's own scale. A resting model must be drawn at exactly this size.
  scale: number;
  // Drawn as a child.
  child: boolean;
}

interface Built {
  readonly frame?: PersonFrame;
  readonly carry?: Carry | undefined;
  mid: readonly CityMesh[]; readonly near: readonly CityMesh[]; readonly close?: readonly CityMesh[];
  face?(expression: FaceExpression, shut?: boolean): CityMesh | undefined; prop?(prop: Prop, screen?: PhoneScreen): CityMesh; paint: string; palette: Palette; scale: number;
}

const g = gaitKinds, none = paletteOf([]);
// The counter barista stands 1.65 m at its crown.
const COUNTER_BOT_SIZE = metres(1.65 / 1.015);
// The near model is built the first time a body comes near. `frame` is how its idle signals find its parts
// (body-idle-pose.ts): offsets of a model fitted to furniture, and the height of a four-legged body's legs.
function single(key: string, gait: BodyGait, draw: LookDraw, paint: string, scale = 1, palette = none, frame?: readonly number[]): Built {
  const framed = (mesh: CityMesh): CityMesh => {
    if (frame) mesh.idleFrame = frame;
    return mesh;
  };
  let near: CityMesh[] | undefined;
  return { mid: [framed(lookMesh(key, false, gait, draw))], get near() { return near ??= [framed(lookMesh(key, true, gait, draw))]; }, paint, palette, scale };
}

// A machine lies on its back like the classic robot: its top toward the pillow, its front looking up.
const onBack = (draw: LookDraw): LookDraw => (m, near) => remapped((s) => draw(s, near), ([x = 0, y = 0, z = 0]) => [y, x, -z])(m);

// How each look rests. Seated, `pose` draws it for the seat (or `seat` names where its thighs meet it), and a creature
// may put its head past the seat's edge (`reach`); asleep, a humanoid lays its head on the pillow (`drape`), and a
// machine or an animal lies on the mattress below it, at the foot of the bed.
interface Resting extends RestFit { pose?: (draw: LookDraw, rest: Rest) => LookDraw; seat?: number; file?: string }

const places = new Map<string, RestPlace>();
// A resting body fitted onto the robot's seat or bed (look-rest.ts), at no more than its walking size.
function rested(key: string, gait: BodyGait, draw: LookDraw, rest: Rest, how: Resting, paint: string, size = 1, palette = none): Built {
  const posed = how.pose ? how.pose(draw, rest) : draw, id = key + "/" + rest;
  let place = places.get(id);
  if (!place) {
    place = how.seat !== undefined && rest === "seated" ? { scale: size, dx: 0, dy: robotSeatHeight - how.seat * size }
      // Fitting a distant animal must not request the close file. Its arrival changes the cache key.
      : fitRest((m) => { if (!how.file || loadedBodyModels(how.file)) posed(m, true); posed(m, false); }, size, rest, how);
    places.set(id, place);
  }
  const fitted = place;
  return single(id, gait, (m, near) => restPlaced((s) => posed(s, near), fitted)(m), paint, fitted.scale, palette,
    [1, fitted.dx / fitted.scale, fitted.dy / fitted.scale, .02]);
}

const asIs: Resting = {}, machine: Resting = { pose: (draw, rest) => rest === "sleeping" ? onBack(draw) : draw };
const creature: Resting = { reach: true };

function build(look: Exclude<BodyLookId, "robot">, id: string, pose: LookPose, child: boolean, worn?: WornLook, profile?: ProfileLook, task = 0): Built {
  const rest = pose === "standing" ? null : pose;
  const robot = (draw: LookDraw, gait: BodyGait, scale = 1, how: Resting = asIs): Built => {
    const bent = look === "robot-dog" ? !!rest : rest === "seated" && (look === "android" || look === "tin-bot");
    const art = creatureLook("automata", look + (bent ? "/rest" : ""), draw);
    const paint = pickOf(robotPaints, id, 1), key = look + art.tag + (task ? "/t" + task : "");
    if (look === "counter-bot") return single(key, gait, art.draw, paint, scale);
    return rest ? rested(key, gait, art.draw, rest, how, paint, scale) : single(key, gait, art.draw, paint, scale, none, [1, 0, 0, .3]);
  };
  const animal = (key: string, gait: BodyGait, draw: (m: MeshSink, rest: boolean, near: boolean) => void, paint: string, scale: number,
    palette = none, legs = .3, file?: string): Built => rest
    ? rested(key, gait, (m, near) => draw(m, true, near), rest, file ? { reach: true, file } : creature, paint, scale, palette)
    : single(key, gait, (m, near) => draw(m, false, near), paint, scale, palette, [1, 0, 0, legs]);
  // An animal drawn from its authored model once that has loaded (look-authored.ts), else from its stand-in.
  const shaped = (key: string, file: string, gait: BodyGait, own: (m: MeshSink, pose: PetPose, near: boolean) => void, coat: Coat, paint: string,
    scale: number, palette: Palette, legs: number): Built => {
    const art = authoredAnimal(file, coat), pose = (r: boolean): PetPose => r ? petPose(rest) : "standing";
    const built = animal(key + (art?.tag ?? ""), gait, (m, r, near) => art ? art.draw(m, pose(r), near) : own(m, pose(r), near), paint, scale, palette, legs, file);
    return { mid: built.mid, scale: built.scale, paint, palette, get near() {
      const parts = built.near;
      if (parts[0]) art?.finish(parts[0], pose(!!rest));
      return parts;
    } };
  };
  switch (look) {
    case "person": {
      const p = personModel(id, child, pose, worn, profile);
      return { mid: p.mid, get frame() { return p.frame; }, get near() { return p.near; }, get close() { return p.close; }, get carry() { return p.carry; },
        face: p.face, prop: p.prop, paint: p.shirt, palette: p.palette, scale: p.scale };
    }
    case "coffee-bot": return robot(coffeeBot, [g.glide, 0], 1, machine);
    // Built into its counter: it never sits or lies down, so it stands in every pose.
    case "counter-bot": return robot(counterBot, [g.barista, task], COUNTER_BOT_SIZE);
    case "robot-dog": return robot((m, near) => robotDog(m, near, !!rest), [g.trot, 0], .8, creature);
    case "vacuum-bot": return robot(vacuumBot, [g.glide, 0]);
    case "delivery-bot": return robot(deliveryBot, [g.glide, 0]);
    case "drone": return robot(drone, [g.hover, 0]);
    case "android": return robot((m, near) => android(m, near, rest === "seated"), [g.biped, 0], 1, { seat: androidSeat, ...humanoid });
    case "tin-bot": return robot((m, near) => tinBot(m, near, rest === "seated"), [g.biped, 1], .95, { seat: tinSeat, ...humanoid });
    case "hexapod": return robot(hexapod, [g.hexapod, 0]);
    case "patrol-bot": return robot(patrolBot, [g.glide, 0], 1, machine);
    case "dog": {
      const breed = pickOf(dogBreeds, id, 3), { coat, palette } = dogCoat(breed, id);
      return shaped("dog/" + breed, breed, [g.trot, 1], (m, pose, near) => drawDog(m, breed, pose, near), dogMarking(breed), coat, dogScale(breed),
        palette, dogLegs(breed));
    }
    case "cat": {
      const kind = pickOf(catCoats, id, 4), { coat, palette } = catCoat(kind, id);
      return shaped("cat/" + kind, "cat", [g.trot, catTune], (m, pose, near) => drawCat(m, kind, pose, near), catMarking(kind), coat,
        catScale(kind), palette, catLegs);
    }
    case "horse": {
      // A horse in one of its coats, a third of them with white socks and a blaze.
      const coat = pickOf(horseCoats, id, 1), socks = idHash(id, 9) % 3 === 0;
      return shaped("horse", "horse", [g.trot, .2], (m, pose, near) => horse(m, pose !== "standing", near), { marking: "socks", mane: "#2a2320" },
        coat, horseScale, paletteOf([socks ? "#efe9dc" : coat]), horseLegs);
    }
    case "pigeon":
    case "gull": {
      const small = look === "pigeon";
      const art = creatureLook("birds", look + (rest ? "/rest" : "/stand"),
        (mesh, close) => (small ? pigeon : gull)(mesh, !!rest, close), small ? 1.45 : 1.1);
      return animal(look + art.tag, [g.hop, 0], (mesh, _rest, close) => art.draw(mesh, close),
        small ? pickOf(pigeonGreys, id, 1) : "#b9b4ab", small ? .55 : .8, none, .3, "birds");
    }
    case "duck": {
      const drake = idHash(id, 5) % 2 === 0;
      return animal("duck/" + drake, [g.waddle, 0], (m, r, near) => duck(m, drake, r, near), "#b9b4ab", .7);
    }
  }
}

// A humanoid lies on its back with its head on the pillow, like the classic robot.
const humanoid: Resting = { pose: (draw, rest) => rest === "sleeping" ? onBack(draw) : draw, drape: true };
const petPose = (rest: Rest | null): PetPose => rest === "sleeping" ? "sleeping" : "lying";

const inks = new Map<string, readonly [number, number, number]>();
function ink(hex: string): readonly [number, number, number] {
  let rgb = inks.get(hex);
  if (!rgb) inks.set(hex, rgb = materialRgb(hex));
  return rgb;
}

// Crowds ask for the same bodies every frame: one model per body, dropped wholesale past a bound.
const bodies = new Map<string, LookModel>();
const maxBodies = 60000;
let seen = 0;
// What each body asked for last, and the model it got.
const lastAsked = new Map<string, { look: BodyLookId; pose: LookPose; child: boolean; dressed: string; shown: string; task: number; model: LookModel }>();

/** The model of a body wearing a look, or undefined for today's robot. A worn look (Clothing) dresses a person in its
 * garments; other looks wear none. `task` is what a working body's arms do (a counter barista's, barista-gait.ts). */
export function lookModel(look: BodyLookId, id: string, pose: LookPose = "standing", child = false, worn?: WornLook,
  profile?: ProfileLook, task = 0): LookModel | undefined {
  if (look === "robot") return undefined;
  const dressed = look === "person" ? wornKey(worn) : "", shown = look === "person" && profile ? profile.key : "";
  // An authored model that has come in since replaces the stand-ins the cached looks were built with.
  if (seen !== bodyModelsVersion()) { seen = bodyModelsVersion(); bodies.clear(); lastAsked.clear(); }
  // Most bodies ask again for what they asked last frame: found by their id, without building the whole key.
  const last = lastAsked.get(id);
  if (last && last.look === look && last.pose === pose && last.child === child && last.dressed === dressed && last.shown === shown && last.task === task)
    return last.model;
  const key = look + "|" + pose + (child ? "|c|" : "||") + id + (dressed ? "|" + dressed : "") + (shown ? "|" + shown : "") + (task ? "|t" + task : "");
  let model = bodies.get(key);
  if (!model) {
    const b = build(look, id, pose, child, dressed ? worn : undefined, shown ? profile : undefined, task), [mid = cityMesh(), ...parts] = b.mid;
    model = { look, pose, mid, parts, get frame() { return b.frame; }, get near() { return b.near; }, get close() { return b.close ?? b.near; }, get carry() { return b.carry; },
      face: (expression, shut) => b.face?.(expression, shut), prop: (prop, screen) => b.prop?.(prop, screen), ink: ink(b.paint), palette: b.palette, scale: b.scale, child };
    if (bodies.size >= maxBodies) { bodies.clear(); lastAsked.clear(); }
    bodies.set(key, model);
  }
  if (lastAsked.size >= maxBodies) lastAsked.clear();
  lastAsked.set(id, { look, pose, child, dressed, shown, task, model });
  return model;
}

const ids = new WeakMap<CityMesh, number>();
let nextId = 0;
const idOf = (mesh: CityMesh): number => {
  let id = ids.get(mesh);
  if (id === undefined) ids.set(mesh, id = nextId++);
  return id;
};
interface Whole { mesh: CityMesh; asked: boolean }
const wholes = new Map<string, Whole>();
// What the merged models hold, in triangle corners (24 bytes each when packed), a model not drawn yet as a few of them.
// Past the limit the ones nobody asked for since the last sweep go. The limit then doubles what stayed, so a full
// street never sweeps and builds the same bodies over and over.
const wholeCap = 1_200_000;
const wholeRecord = 200;
let held = 0, sweepAt = wholeCap;
function hold(corners: number): void {
  held += corners;
  if (held <= sweepAt) return;
  held = 0;
  for (const [key, whole] of wholes) {
    if (!whole.asked) { wholes.delete(key); continue; }
    whole.asked = false;
    held += wholeRecord + heldCorners(whole.mesh);
  }
  sweepAt = Math.max(wholeCap, held * 2);
}

const packs = new WeakMap<CityMesh, Float32Array>();
const heldCorners = (mesh: CityMesh): number => (packs.get(mesh)?.length ?? 0) / 6;
/** A look's plain parts as one model (scaled by `size`, then offset along x and y), for riders seated in vehicles and on
 * saddles. Every rider of a city asks for one each frame and few are on screen, so it is merged when it is first drawn,
 * and keeps only what the painters upload: its faces are merged again for the rare reader of them. */
export function lookWhole(model: LookModel, under?: CityMesh, dx = 0, dy = 0, size = 1): CityMesh {
  const meshes = [model.mid, ...model.parts], key = (under ? idOf(under) + "+" : "") + meshes.map(idOf).join(",") + "@" + dx + "," + dy + "x" + size;
  let whole = wholes.get(key);
  if (!whole) {
    const gait = model.mid.gait ?? [g.person, 1], radius = (under?.radius ?? model.mid.radius ?? 1) + (under ? .2 : 0);
    const mesh = drawnLater(() => {
      const sink = cityMesh();
      for (const face of under?.faces ?? []) sink.surface(face.points, face.paint, null, null);
      for (const part of meshes) for (const face of part.faces) sink.surface(face.points.map(([x = 0, y = 0, z = 0]) => [x * size + dx, y * size + dy, z * size]), face.paint, null, null);
      return finishLookMesh(sink, gait, radius);
    }, { gait: { value: gait }, radius: { value: radius }, ...(!under && !dx && !dy && size === 1 && { joins: { value: meshes } }) });
    wholes.set(key, whole = { mesh, asked: true });
    hold(wholeRecord);
  }
  whole.asked = true;
  return whole.mesh;
}

const unbuilt = cityMesh();
function drawnLater(build: () => CityMesh, known: PropertyDescriptorMap): CityMesh {
  let last: WeakRef<CityMesh> | undefined;
  const built = (): CityMesh => {
    let mesh = last?.deref();
    if (!mesh) last = new WeakRef(mesh = build());
    return mesh;
  };
  const mesh = Object.create(unbuilt, { ...known,
    faces: { get: () => built().faces }, vertices: { get: () => built().vertices }, vertexCount: { get: () => built().vertexCount },
    packedVertices: { get: () => {
      let packed = packs.get(mesh);
      if (!packed) { packs.set(mesh, packed = new Float32Array((last?.deref() ?? build()).vertices)); hold(packed.length / 6); }
      return packed;
    } },
  }) as CityMesh;
  return mesh;
}

/** The pose a look model is drawn in for a body posture: seated, asleep, or standing for walking, working or riding. */
export const lookPose = (posture: string | undefined): LookPose =>
  posture === "seated" ? "seated" : posture === "sleeping" ? "sleeping" : "standing";

// Looks that ride a bicycle, cart or horse in the robot's place. Other looks keep the robot rider there.
const riding: ReadonlySet<BodyLookId> = new Set(["person", "android", "tin-bot"]);

/** The seated look of a rider on a saddle, or undefined when the rider stays today's robot. */
export const riderLook = (look: BodyLookId, id: string, profile?: ProfileLook, worn?: WornLook): LookModel | undefined =>
  riding.has(look) ? lookModel(look, id, "seated", false, worn, profile) : undefined;

/** A bare carrier with a seated rider look on its saddle (x along, y the seat surface), as one plain model. */
export const riddenMesh = (carrier: CityMesh, rider: LookModel, saddle: readonly [number, number]): CityMesh =>
  lookWhole(rider, carrier, saddle[0], saddle[1] - robotSeatHeight, rider.scale);

/** The size a look draws at on a body of a scale: a resting look exactly at its fitted size, a standing one no larger
 * than the robot whose place it takes. */
export const restingSize = (model: LookModel, scale: number): number =>
  scale * (model.pose === "standing" ? Math.min(1, model.scale) : model.scale);
