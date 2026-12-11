import assert from "node:assert/strict";
import { test } from "vitest";
import { garments, type Clothes } from "@noopolis/model";
import { robotHardware, type SceneCamera } from "../layout/index.ts";
import type { WornNow } from "../../core/index.ts";
import { lookModel } from "./body-look-models.ts";
import { dressPerson } from "./look-person-dress.ts";
import { personOf } from "./look-person-traits.ts";
import { detailedRobotParts } from "./robot-body.ts";
import { robotBodyFrame, type BodyPart } from "./robot-body-render.ts";
import { trafficInstances, type TrafficInstance } from "./traffic-models.ts";
import { momentLook, umbrellaUp, wornKey, wornLook, wornParts, type WornLook } from "./worn-look.ts";

const warm: Clothes = { head: "hat", top: "sweater", legs: "trousers", feet: "boots", outerwear: "coat", accessory: "umbrella" };

test("every garment in the catalogue draws as exactly one shared part named after its slot", () => {
  const slots = { head: "head", top: "top", legs: "legs", feet: "feet", outerwear: "outer", accessory: "carry" } as const;
  for (const garment of garments) {
    const parts = wornParts(wornLook({ [garment.slot]: garment.id }, "standing", true, 1));
    assert.equal(parts.length, 1, garment.id);
    assert.ok(parts[0]?.startsWith(slots[garment.slot] + ":" + garment.id), garment.id + " draws as " + parts[0]);
  }
  assert.deepEqual(wornParts(wornLook(warm, "standing", false, 0)),
    ["head:hat", "top:sweater", "legs:trousers", "feet:boots", "outer:coat", "carry:umbrella-furled"]);
  assert.deepEqual(wornParts(wornLook({ head: "crown", top: "boots" }, "standing", true, 0)), []);
  assert.equal(wornKey(wornLook(warm, "sleeping", true, 1)), "");
});

test("an umbrella opens only in the rain outdoors, and is put away seated", () => {
  const carry = (outdoors: boolean, rain: number, posture: "standing" | "seated" = "standing") =>
    wornLook({ accessory: "umbrella" }, posture, outdoors, rain).carry;
  assert.equal(carry(true, .5), "umbrella-open");
  assert.equal(carry(true, .05), "umbrella-open");
  assert.equal(carry(true, .02), "umbrella-furled");
  assert.equal(carry(false, .9), "umbrella-furled");
  assert.equal(carry(true, .9, "seated"), undefined);
  assert.equal(umbrellaUp(.3, true) && !umbrellaUp(.3, false) && !umbrellaUp(0, true), true);
});

test("a robot wears its garments as shared parts after its own five, a worn top replacing the era's", () => {
  const hardware = robotHardware("ana"), look = wornLook(warm, "standing", true, .6);
  const bare = detailedRobotParts(hardware, "standing", "tunic"), dressed = detailedRobotParts(hardware, "standing", "tunic", false, look);
  assert.equal(dressed.length, bare.length + 5);
  assert.notEqual(dressed[0], bare[0], "the era tunic gives way to the sweater and trousers");
  assert.notEqual(dressed[1], bare[1], "the hat sits on the helmet");
  assert.deepEqual(dressed.slice(2, 5), bare.slice(2, 5));
  // Another robot in the same garments shares every garment mesh: no draw per agent.
  const other = detailedRobotParts(robotHardware("someone-else"), "standing", "casual", false, look);
  assert.deepEqual(other.slice(-5), dressed.slice(-5));
  assert.equal(detailedRobotParts(hardware, "standing", "tunic", false, wornLook({}, "standing", true, 0)), bare);
});

test("a person wears the look's own parts for each garment, recoloured", () => {
  const own = personOf("ana", false), dressed = dressPerson(own, wornLook({ head: "hat", outerwear: "raincoat", accessory: "bag", top: "shirt" }, "standing", true, 0));
  assert.equal(dressed.garment, "coat");
  assert.equal(dressed.hat, "brim");
  assert.equal(dressed.bag, "shoulder");
  assert.notDeepEqual(dressed.palette, own.palette);
  assert.equal(dressPerson(own, wornLook({ legs: "skirt" }, "standing", true, 0)).garment, "skirt");
  assert.equal(dressPerson(own, wornLook({ head: "headscarf" }, "standing", true, 0)).hair, "headscarf");
  const plain = lookModel("person", "ana"), rainy = lookModel("person", "ana", "standing", false, wornLook({ accessory: "umbrella" }, "standing", true, 1));
  assert.ok(plain && rainy);
  assert.equal(rainy.near.length, plain.near.length + 1);
});

const camera: Pick<SceneCamera, "scale" | "project" | "down" | "w" | "h"> = { w: 200, h: 200, scale: 30, down: [0, -1, 0],
  project: ([x = 0, y = 0, z = 0]) => ({ x: 100 + x * 30, y: 100 - y * 30, depth: z }) };
const walker = (inside = false): TrafficInstance => {
  const [instance] = trafficInstances([{ id: "ana", at: [0, 0, 0], mode: "walk", moving: true, stride: .4, ...(inside && { inside: true }) }]);
  assert.ok(instance);
  return instance;
};
const partsOf = (worn: WornNow | undefined, inside = false): BodyPart[] => {
  const item = walker(inside), drawn = robotBodyFrame(camera, item.mesh, null, [item], Infinity, null, { tick: 3, worn }).traffic ?? [];
  return drawn.filter((part): part is BodyPart => part !== item);
};

test("the frame's outfit dresses a near walker, its umbrella up only out in the rain", () => {
  const plain = partsOf(undefined), coat = partsOf({ of: (id) => (id === "ana" ? { outerwear: "coat" } : undefined), rain: 0 });
  assert.equal(coat.length, plain.length + 1);
  const umbrella = { of: (): Clothes => ({ accessory: "umbrella" }), rain: .8 };
  const open = partsOf(umbrella).at(-1)?.mesh, indoors = partsOf(umbrella, true).at(-1)?.mesh, dry = partsOf({ ...umbrella, rain: 0 }).at(-1)?.mesh;
  assert.ok(open && indoors && dry);
  assert.notEqual(open, indoors);
  assert.equal(indoors, dry);
  assert.ok(Math.max(...open.faces.flatMap((face) => face.points.map((p) => p[1] ?? 0))) > 1.4, "the open canopy is over the head");
  assert.equal(partsOf({ of: () => undefined, rain: 1 }).length, plain.length);
});

test("a body out of doors with empty hands shares one empty moment look, and the key of any look joins its parts", () => {
  assert.equal(momentLook(undefined, false, "standing"), momentLook(undefined, false, "seated"));
  assert.deepEqual(momentLook(undefined, true, "seated"), { settled: "chair" });
  const looks: WornLook[] = [{}, { top: "shirt", legs: "trousers" }, { tray: "full", settled: "hook" }];
  for (const look of looks) assert.equal(wornKey(look), wornParts(look).join(","));
});
