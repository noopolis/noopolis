// The model of a body look for one body: which variant its id wears (a person's age, build and dress, a dog's breed),
// its paint, its size against today's robot and its two levels of detail. The robot look has none: it keeps
// today's robot models. Looks only: the same id always draws the same body, and nothing here moves it.
import type { BodyLookId, BodyLookOf } from "@noopolis/model";
import { cityMesh, materialRgb, type CityMesh } from "./city-mesh.ts";
import { gaitKinds, robotSeatHeight, type BodyGait, type Palette } from "../layout/index.ts";
import { finishLookMesh, horseCoats, idHash, lookMesh, paletteOf, pickOf, pigeonGreys, robotPaints, type LookDraw } from "./look-kit.ts";
import { personModel, type PersonPose } from "./look-people.ts";
import { coffeeBot, deliveryBot, drone, robotDog, vacuumBot } from "./look-robots.ts";
import { android, hexapod, patrolBot, tinBot } from "./look-robots-2.ts";
import { duck, gull, horse, pigeon } from "./look-animals.ts";
import { catCoat, catCoats, dogBreeds, dogCoat, dogScale, drawCat, drawDog } from "./look-pets.ts";

export type { BodyLookOf };
export type LookPose = PersonPose;

export interface LookModel {
  look: BodyLookId;
  // The plain body, drawn from afar and by the crowd.
  mid: CityMesh;
  // More plain parts drawn at the body's place (a person's head, hair, hat and bag), each shared across the crowd.
  parts: readonly CityMesh[];
  // The parts drawn close up, in place of the plain ones.
  near: readonly CityMesh[];
  ink: readonly [number, number, number];
  // The body's own colours (look-palette.ts): a person's skin, hair, clothes and shoes; a pet's markings.
  palette: Palette;
  // Size against today's robot, on top of the body's own scale.
  scale: number;
}

interface Built { mid: readonly CityMesh[]; near: readonly CityMesh[]; paint: string; palette: Palette; scale: number }

const g = gaitKinds, none = paletteOf([]);
const single = (key: string, gait: BodyGait, draw: LookDraw, paint: string, scale = 1, palette = none): Built =>
  ({ mid: [lookMesh(key, false, gait, draw)], near: [lookMesh(key, true, gait, draw)], paint, palette, scale });

function build(look: Exclude<BodyLookId, "robot">, id: string, pose: LookPose, child: boolean): Built {
  const rest = pose !== "standing", robot = (draw: LookDraw, gait: BodyGait, scale = 1): Built =>
    single(look, gait, draw, pickOf(robotPaints, id, 1), scale);
  switch (look) {
    case "person": {
      const p = personModel(id, child, pose);
      return { mid: p.mid, near: p.near, paint: p.shirt, palette: p.palette, scale: p.scale };
    }
    case "coffee-bot": return robot(coffeeBot, [g.glide, 0]);
    case "robot-dog": return robot(robotDog, [g.trot, 0], .8);
    case "vacuum-bot": return robot(vacuumBot, [g.glide, 0]);
    case "delivery-bot": return robot(deliveryBot, [g.glide, 0]);
    case "drone": return robot(drone, [g.hover, 0]);
    case "android": return robot(android, [g.biped, 0]);
    case "tin-bot": return robot(tinBot, [g.biped, 1], .95);
    case "hexapod": return robot(hexapod, [g.hexapod, 0]);
    case "patrol-bot": return robot(patrolBot, [g.glide, 0]);
    case "dog": {
      const breed = pickOf(dogBreeds, id, 3), { coat, palette } = dogCoat(breed, id);
      return single("dog/" + breed + "/" + rest, [g.trot, 1], (m, near) => drawDog(m, breed, rest, near), coat, dogScale[breed], palette);
    }
    case "cat": {
      const kind = pickOf(catCoats, id, 4), { coat, palette } = catCoat(kind, id);
      return single("cat/" + kind + "/" + rest, [g.trot, .25], (m, near) => drawCat(m, kind, rest, near), coat, kind === "longhair" ? .4 : .36, palette);
    }
    case "horse": return single("horse/" + rest, [g.trot, .2], (m, near) => horse(m, rest, near), pickOf(horseCoats, id, 1), 1.8);
    case "pigeon": return single("pigeon/" + rest, [g.hop, 0], (m, near) => pigeon(m, rest, near), pickOf(pigeonGreys, id, 1), .55);
    case "gull": return single("gull/" + rest, [g.hop, 0], (m, near) => gull(m, rest, near), "#b9b4ab", .8);
    case "duck": {
      const drake = idHash(id, 5) % 2 === 0;
      return single("duck/" + drake + "/" + rest, [g.waddle, 0], (m, near) => duck(m, drake, rest, near), "#b9b4ab", .7);
    }
  }
}

const inks = new Map<string, readonly [number, number, number]>();
function ink(hex: string): readonly [number, number, number] {
  let rgb = inks.get(hex);
  if (!rgb) inks.set(hex, rgb = materialRgb(hex));
  return rgb;
}

// Crowds ask for the same bodies every frame: one model per body, dropped wholesale past a bound.
const bodies = new Map<string, LookModel>();
const maxBodies = 60000;

/** The model of a body wearing a look, or undefined for today's robot. */
export function lookModel(look: BodyLookId, id: string, pose: LookPose = "standing", child = false): LookModel | undefined {
  if (look === "robot") return undefined;
  const key = look + "|" + pose + (child ? "|c|" : "||") + id;
  let model = bodies.get(key);
  if (!model) {
    const b = build(look, id, pose, child), [mid = cityMesh(), ...parts] = b.mid;
    model = { look, mid, parts, near: b.near, ink: ink(b.paint), palette: b.palette, scale: b.scale };
    if (bodies.size >= maxBodies) bodies.clear();
    bodies.set(key, model);
  }
  return model;
}

const ids = new WeakMap<CityMesh, number>();
let nextId = 0;
const idOf = (mesh: CityMesh): number => {
  let id = ids.get(mesh);
  if (id === undefined) ids.set(mesh, id = nextId++);
  return id;
};
const merged = new Map<string, CityMesh>();

/** A look's plain parts as one model (offset along x and y), for riders seated in vehicles and on saddles. */
export function lookWhole(model: LookModel, under?: CityMesh, dx = 0, dy = 0): CityMesh {
  const meshes = [model.mid, ...model.parts], key = (under ? idOf(under) + "+" : "") + meshes.map(idOf).join(",") + "@" + dx + "," + dy;
  let mesh = merged.get(key);
  if (!mesh) {
    const sink = cityMesh();
    for (const face of under?.faces ?? []) sink.surface(face.points, face.paint, null, null);
    for (const part of meshes) for (const face of part.faces) sink.surface(face.points.map(([x = 0, y = 0, z = 0]) => [x + dx, y + dy, z]), face.paint, null, null);
    mesh = finishLookMesh(sink, model.mid.gait ?? [g.person, 1], (under?.radius ?? model.mid.radius ?? 1) + (under ? .2 : 0));
    if (merged.size > 4000) merged.clear();
    merged.set(key, mesh);
  }
  return mesh;
}

/** The pose a look model is drawn in for a body posture: seated, asleep, or standing for walking, working or riding. */
export const lookPose = (posture: string | undefined): LookPose =>
  posture === "seated" ? "seated" : posture === "sleeping" ? "sleeping" : "standing";

// Looks that ride a bicycle, cart or horse in the robot's place. Other looks keep the robot rider there.
const riding: ReadonlySet<BodyLookId> = new Set(["person", "android", "tin-bot"]);

/** The seated look of a rider on a saddle, or undefined when the rider stays today's robot. */
export const riderLook = (look: BodyLookId, id: string): LookModel | undefined =>
  riding.has(look) ? lookModel(look, id, "seated") : undefined;

/** A bare carrier with a seated rider look on its saddle (x along, y the seat surface), as one plain model. */
export const riddenMesh = (carrier: CityMesh, rider: LookModel, saddle: readonly [number, number]): CityMesh =>
  lookWhole(rider, carrier, saddle[0], saddle[1] - robotSeatHeight);
