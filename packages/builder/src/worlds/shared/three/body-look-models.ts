// The model of a body look for one body: which variant its id wears (a person's age, build and dress, a dog's breed),
// its paint, its size against today's robot and its two levels of detail. The robot look has none: it keeps
// today's robot models. Looks only: the same id always draws the same body, and nothing here moves it.
import type { BodyLookId, BodyLookOf } from "@noopolis/model";
import { cityMesh, materialRgb, type CityMesh } from "./city-mesh.ts";
import { finishTintedMesh } from "./robot-body-geometry.ts";
import { gaitKinds, robotSeatHeight, type BodyGait } from "../layout/index.ts";
import { dogCoats, catCoats, horseCoats, idHash, lookMesh, pickOf, pigeonGreys, robotPaints, shirtColors, type LookDraw } from "./look-kit.ts";
import { drawPerson, personVariant, type PersonPose } from "./look-people.ts";
import { coffeeBot, deliveryBot, drone, robotDog, vacuumBot } from "./look-robots.ts";
import { android, hexapod, patrolBot, tinBot } from "./look-robots-2.ts";
import { cat, dog, dogBreeds, dogScale, duck, gull, horse, pigeon } from "./look-animals.ts";

export type { BodyLookOf };
export type LookPose = PersonPose;

export interface LookModel {
  look: BodyLookId;
  // The plain model, drawn from afar and by the crowd.
  mid: CityMesh;
  // The model drawn close up, in place of the plain one.
  near: CityMesh;
  ink: readonly [number, number, number];
  // Size against today's robot, on top of the body's own scale.
  scale: number;
}

interface Variant { key: string; gait: BodyGait; scale: number; paints: readonly string[]; draw: LookDraw }

const g = gaitKinds;
const fixed = ["#b9b4ab"] as const;
const robotLook = (key: string, gait: BodyGait, draw: LookDraw, scale = 1): Variant => ({ key, gait, scale, paints: robotPaints, draw });

function variant(look: Exclude<BodyLookId, "robot">, id: string, pose: LookPose, child: boolean): Variant {
  const rest = pose !== "standing";
  switch (look) {
    case "person": {
      const v = personVariant(id, child);
      return { key: "person/" + v + "/" + pose, gait: [g.biped, 0], scale: 1, paints: shirtColors, draw: (m, near) => drawPerson(m, v, pose, near) };
    }
    case "coffee-bot": return robotLook(look, [g.glide, 0], coffeeBot);
    case "robot-dog": return robotLook(look, [g.trot, 0], robotDog, .8);
    case "vacuum-bot": return robotLook(look, [g.glide, 0], vacuumBot);
    case "delivery-bot": return robotLook(look, [g.glide, 0], deliveryBot);
    case "drone": return robotLook(look, [g.hover, 0], drone);
    case "android": return robotLook(look, [g.biped, 0], android);
    case "tin-bot": return robotLook(look, [g.biped, 1], tinBot, .95);
    case "hexapod": return robotLook(look, [g.hexapod, 0], hexapod);
    case "patrol-bot": return robotLook(look, [g.glide, 0], patrolBot);
    case "dog": {
      const breed = pickOf(dogBreeds, id, 3);
      return { key: "dog/" + breed + "/" + rest, gait: [g.trot, 1], scale: dogScale[breed], paints: dogCoats, draw: (m, near) => dog(m, breed, rest, near) };
    }
    case "cat": return { key: "cat/" + rest, gait: [g.trot, .25], scale: .36, paints: catCoats, draw: (m, near) => cat(m, rest, near) };
    case "horse": return { key: "horse/" + rest, gait: [g.trot, .2], scale: 1.8, paints: horseCoats, draw: (m, near) => horse(m, rest, near) };
    case "pigeon": return { key: "pigeon/" + rest, gait: [g.hop, 0], scale: .55, paints: pigeonGreys, draw: (m, near) => pigeon(m, rest, near) };
    case "gull": return { key: "gull/" + rest, gait: [g.hop, 0], scale: .8, paints: fixed, draw: (m, near) => gull(m, rest, near) };
    case "duck": {
      const drake = idHash(id, 5) % 2 === 0;
      return { key: "duck/" + drake + "/" + rest, gait: [g.waddle, 0], scale: .7, paints: fixed, draw: (m, near) => duck(m, drake, rest, near) };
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
    const v = variant(look, id, pose, child);
    model = { look, mid: lookMesh(v.key, false, v.gait, v.draw), near: lookMesh(v.key, true, v.gait, v.draw), ink: ink(pickOf(v.paints, id, 1)), scale: v.scale };
    if (bodies.size >= maxBodies) bodies.clear();
    bodies.set(key, model);
  }
  return model;
}

/** The pose a look model is drawn in for a body posture: seated, asleep, or standing for walking, working or riding. */
export const lookPose = (posture: string | undefined): LookPose =>
  posture === "seated" ? "seated" : posture === "sleeping" ? "sleeping" : "standing";

// Looks that ride a bicycle, cart or horse in the robot's place. Other looks keep the robot rider there.
const riding: ReadonlySet<BodyLookId> = new Set(["person", "android", "tin-bot"]);

/** The seated look of a rider on a saddle, or undefined when the rider stays today's robot. */
export const riderLook = (look: BodyLookId, id: string): LookModel | undefined =>
  riding.has(look) ? lookModel(look, id, "seated") : undefined;

const ridden = new WeakMap<CityMesh, Map<CityMesh, CityMesh>>();

/** A bare carrier with a seated rider look on its saddle (x along, y the seat surface), as one plain model. */
export function riddenMesh(carrier: CityMesh, rider: LookModel, saddle: readonly [number, number]): CityMesh {
  let byRider = ridden.get(carrier);
  if (!byRider) ridden.set(carrier, byRider = new Map());
  let mesh = byRider.get(rider.mid);
  if (!mesh) {
    const sink = cityMesh(), [dx, surface] = saddle, dy = surface - robotSeatHeight;
    for (const face of carrier.faces) sink.surface(face.points, face.paint, null, null);
    for (const face of rider.mid.faces) sink.surface(face.points.map(([x = 0, y = 0, z = 0]) => [x + dx, y + dy, z]), face.paint, null, null);
    mesh = finishTintedMesh(sink, (carrier.radius ?? 1) + .2);
    byRider.set(rider.mid, mesh);
  }
  return mesh;
}
