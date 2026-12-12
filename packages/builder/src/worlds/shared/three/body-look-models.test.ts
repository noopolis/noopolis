import { test } from "vitest";
import assert from "node:assert/strict";
import { bodyLookIds, bodyLookResolver } from "@noopolis/model";
import type { Presentation, ProfileLook } from "../../core/index.ts";
import { metres, eyeCamera, packRgb, type SceneCamera } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { personOf } from "./look-person-traits.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";
import { cityMesh, type CityMesh } from "./city-mesh.ts";

const as = (presents: Presentation): ProfileLook => ({ presents, picks: {}, key: presents });
const faces = (meshes: readonly CityMesh[]): number => meshes.reduce((n, mesh) => n + mesh.faces.length, 0);
const top = (meshes: readonly CityMesh[]): number => Math.max(...meshes.flatMap((mesh) => mesh.faces.flatMap((face) => face.points.map((p) => p[1] ?? 0))));
const robotHeight = (): number => {
  const [robot] = trafficInstances([{ id: "a", mode: "walk", at: [0, 0, 0] }]);
  assert.ok(robot);
  return top([robot.mesh]);
};

test("every look but the robot has plain and near models with its gait, on its feet", () => {
  for (const look of bodyLookIds) {
    const model = lookModel(look, "agent-7");
    if (look === "robot") { assert.equal(model, undefined); continue; }
    assert.ok(model, look);
    const plain = [model.mid, ...model.parts];
    assert.ok(plain.every((mesh) => mesh.gait) && model.near.every((mesh) => mesh.gait), look + " has a gait");
    assert.ok(faces(model.near) >= faces(plain), look + " is more detailed close up");
    assert.ok(faces(plain) < 420, look + " stays light for crowds: " + faces(plain) + " faces");
    const lowest = Math.min(...plain.flatMap((mesh) => mesh.faces.flatMap((face) => face.points.map((p) => p[1] ?? 0))));
    assert.ok(lowest > -.02, look + " stands on the ground");
    for (const pose of ["seated", "sleeping"] as const) assert.ok(lookModel(look, "agent-7", pose)?.mid.faces.length, look + " " + pose);
  }
});

test("people vary in every trait from their seed, and the same id is always the same person", () => {
  assert.deepEqual(personOf("a", false), personOf("a", false));
  assert.equal(lookModel("person", "a")?.mid, lookModel("person", "a")?.mid);
  const people = Array.from({ length: 3000 }, (_, i) => personOf("p" + i, i % 7 === 0));
  const seen = (key: keyof ReturnType<typeof personOf>): number => new Set(people.map((p) => String(p[key]))).size;
  assert.equal(seen("age"), 3);
  assert.equal(seen("build"), 6);
  assert.equal(seen("garment"), 7);
  assert.equal(seen("hair"), 13);
  assert.equal(seen("hat"), 5);
  assert.equal(seen("beard"), 6);
  for (const key of ["eyes", "nose", "mouth"] as const) assert.equal(seen(key), 5, key);
  assert.ok(seen("palette") > 2950, "colourways barely repeat: " + seen("palette"));
  assert.ok(people.some((p) => p.cane) && people.some((p) => p.glasses !== "none") && people.some((p) => p.bag === "backpack"));
});

test("women and men read apart: no beards or men's cuts on women, no dresses on men, the profile overrides the seed", () => {
  const women = Array.from({ length: 2000 }, (_, i) => personOf("w" + i, false, as("woman")));
  const men = Array.from({ length: 2000 }, (_, i) => personOf("m" + i, false, as("man")));
  assert.ok(women.every((p) => p.presents === "woman" && p.beard === "none" && !["buzz", "bald", "balding", "sidepart"].includes(p.hair)));
  assert.ok(men.every((p) => p.presents === "man" && p.garment !== "dress" && p.garment !== "skirt"));
  assert.ok(men.some((p) => p.beard !== "none"));
  const crowd = Array.from({ length: 2000 }, (_, i) => personOf("c" + i, false).presents);
  const share = crowd.filter((p) => p === "woman").length / crowd.length;
  assert.ok(share > .45 && share < .55, "the crowd is about half women: " + share);
  assert.notEqual(lookModel("person", "x", "standing", false, undefined, as("woman")), lookModel("person", "x", "standing", false, undefined, as("man")));
});

test("a profile's age and appearance set the look over the seed, and hair stays a natural colour", () => {
  const picks = { hair: "bun", hairColor: "dark brown", skin: "light olive", glasses: "round", top: "mustard", topCut: "fitted", bottom: "grey" } as const;
  for (let i = 0; i < 50; i++) {
    const p = personOf("p" + i, false, { presents: "woman", years: 34, picks, key: "mara" });
    assert.deepEqual([p.age, p.hair, p.glasses, p.garment, p.shirt], ["adult", "bun", "round", "fitted", "#c99a2e"]);
    assert.deepEqual([p.palette[0], p.palette[1], p.palette[2]], [packRgb("#d9ab84"), packRgb("#2f2119"), packRgb("#7c7d80")]);
  }
  assert.ok(Array.from({ length: 50 }, (_, i) => personOf("e" + i, false, { years: 78, picks: {}, key: "78" })).every((p) => p.age === "elder"));
  const hues = new Set(Array.from({ length: 3000 }, (_, i) => personOf("h" + i, false).palette[1]));
  for (const dyed of ["#c25a9a", "#4a7ac2", "#3e9f8a", "#8a5ac2", "#d0466a"]) assert.ok(!hues.has(packRgb(dyed)), dyed);
});

test("a crowd of different people draws from a bounded set of shared parts", () => {
  const meshes = new Set<CityMesh>();
  for (let i = 0; i < 5000; i++) {
    const model = lookModel("person", "crowd-" + i, "standing", i % 8 === 0);
    assert.ok(model);
    for (const mesh of [model.mid, ...model.parts]) meshes.add(mesh);
  }
  // Women and men each have their own body frames, so the bound covers both sets.
  assert.ok(meshes.size < 200, "shared plain parts: " + meshes.size);
});

test("adults stand at least as tall as the classic robot, children smaller", () => {
  const robot = robotHeight();
  for (let i = 0; i < 400; i++) {
    const adult = lookModel("person", "tall-" + i);
    assert.ok(adult);
    if (personOf("tall-" + i, false).age === "adult") assert.ok(top([adult.mid, ...adult.parts]) * adult.scale >= robot, "person " + i);
  }
  const [kid] = trafficInstances([{ id: "k", mode: "walk", at: [0, 0, 0], child: true }], "modern", {}, undefined,
    bodyLookResolver({ id: "w", people: [{ id: "k", bodyLook: "person" }] }));
  assert.ok(kid && top([kid.mesh]) * kid.scale < robot);
});

test("dogs and cats come in breeds and coats", () => {
  const dogs = new Set<CityMesh>(), coats = new Set<string>(), cats = new Set<CityMesh>();
  for (let i = 0; i < 400; i++) {
    const dog = lookModel("dog", "d" + i), cat = lookModel("cat", "c" + i);
    assert.ok(dog && cat);
    dogs.add(dog.mid);
    cats.add(cat.mid);
    coats.add(String(dog.ink) + dog.palette.join());
  }
  assert.equal(dogs.size, 11);
  assert.equal(cats.size, 6);
  assert.ok(coats.size >= 25, "dog coats: " + coats.size);
});

test("walkers wear the world's looks in their own colours; without a mix they stay robots", () => {
  const poses = [{ id: "a", mode: "walk", at: [0, 0, 0] as [number, number, number], moving: true, stride: .4 }];
  const [robot] = trafficInstances(poses);
  assert.equal(robot?.body?.look, undefined);
  const looks = bodyLookResolver({ id: "w", people: [{ id: "a", bodyLook: "person" }] });
  const [person] = trafficInstances(poses, "modern", {}, undefined, looks);
  const look = person?.body?.look;
  assert.ok(person && look?.look === "person" && person.mesh === look.mid && person.step !== 0);
  const camera: Pick<SceneCamera, "scale" | "project" | "down" | "w" | "h"> = { w: 200, h: 200, scale: 2, down: [0, -1, 0],
    project: ([x = 0, y = 0, z = 0]) => ({ x: 100 + x * 2, y: 100 - y * 2, depth: z }) };
  const drawn = robotBodyFrame(camera, trafficInstances([])[0]?.mesh ?? look.mid, null, [person], 0).traffic ?? [];
  assert.equal(drawn.length, 1 + look.parts.length);
  assert.ok(drawn.every((part) => part.palette === look.palette));
});

test("a person rides a bike in the robot's place, and a dog leaves the robot on it", () => {
  const poses = [{ id: "bike", mode: "cycle", driver: "a", at: [0, 0, 0] as [number, number, number], moving: true }];
  const [robot] = trafficInstances(poses);
  const [person] = trafficInstances(poses, "modern", {}, undefined, bodyLookResolver({ id: "w", people: [{ id: "a", bodyLook: "person" }] }));
  const [dog] = trafficInstances(poses, "modern", {}, undefined, bodyLookResolver({ id: "w", people: [{ id: "a", bodyLook: "dog" }] }));
  assert.equal(person?.body?.look?.look, "person");
  assert.notEqual(person?.mesh, robot?.mesh);
  assert.equal(dog?.mesh, robot?.mesh);
});

test("to a real eye, people a few pixels tall share one stand-in body in their own colours; near ones keep their own", () => {
  const looks = bodyLookResolver({ id: "w", people: ["a", "b", "c"].map(id => ({ id, bodyLook: "person" as const })) });
  // At the origin looking along -z, 100 pixels of focal length: a person stands under 16 pixels some 6 units off.
  const people = trafficInstances([["a", -3], ["b", -40], ["c", -60]].map(([id, z]) =>
    ({ id: String(id), mode: "walk", at: [0, 0, Number(z)] as [number, number, number], moving: true, stride: .4 })), "modern", {}, undefined, looks);
  const [near, far, farther] = people;
  assert.ok(near?.body?.look && far?.body?.look && farther?.body?.look);
  const drawn = robotBodyFrame(eyeCamera([0, .5, 0], 0, 0, 90, 200, 200), cityMesh(), null, people, Infinity).traffic ?? [];
  const body = (id: string) => drawn.find(item => item.id === id && item.palette)?.mesh;
  assert.equal(body("b"), body("c"), "the two far ones draw as one shape");
  assert.notEqual(body("b"), far.body.look.mid);
  assert.ok(drawn.filter(item => item.id === "b").every(item => item.palette === far.body?.look?.palette), "each in its own colours");
  assert.notEqual(body("a"), body("b"), "the near one keeps its own body");
});

test("a body inside a building is marked for indoor light, and a lamp-lit window figure keeps its own bit", () => {
  const light = (pose: { inside?: boolean; roomLight?: number }): number | undefined =>
    trafficInstances([{ id: "a", mode: "walk", at: [0, 0, 0], ...pose }])[0]?.roomLight;
  assert.equal(light({}), undefined, "out in the street");
  assert.equal(light({ inside: true }), 4, "indoors");
  assert.equal(light({ roomLight: 1 }), 1, "a figure seen through a lit window");
  assert.equal(light({ inside: true, roomLight: 1 }), 5, "both");
});

test("a counter barista's task picks its arms' motion and the traffic pose hands it on, standing tall enough to work over a counter", () => {
  const rest = lookModel("counter-bot", "c")!, pulling = lookModel("counter-bot", "c", "standing", false, undefined, undefined, 3)!;
  assert.deepEqual(rest.mid.gait, [9, 0]);
  assert.deepEqual(pulling.mid.gait, [9, 3], "the task is the gait's tune");
  assert.ok(top([rest.mid]) * rest.scale > metres(1.6), "its head stands above the machine");
  const [drawn] = trafficInstances([{ id: "c", mode: "walk", at: [0, 0, 0], stride: 1, step: .5, task: 3 }], "modern", {}, undefined,
    Object.assign(() => "counter-bot" as const, {}));
  assert.deepEqual(drawn?.mesh.gait, [9, 3]);
  assert.equal(drawn?.step, .5, "its work phase drives the arms");
});

test("people keep real proportions close up: an adult about seven and a half heads tall, a child of seven tenths", () => {
  const ys = (mesh: CityMesh | undefined): number[] => mesh?.faces.flatMap((face) => face.points.map((p) => p[1] ?? 0)) ?? [];
  const measure = (id: string, child: boolean): readonly [heads: number, tall: number] => {
    const model = lookModel("person", id, "standing", child);
    assert.ok(model);
    // The close body and the bare head: the first two close parts (look-people.ts).
    const [body, head] = model.close, skull = ys(head), whole = [...ys(body), ...skull];
    return [Math.max(...whole) / (Math.max(...skull) - Math.min(...skull)), Math.max(...whole) * model.scale];
  };
  const adults = Array.from({ length: 60 }, (_, i) => "a" + i).filter((id) => personOf(id, false).age === "adult").map((id) => measure(id, false));
  const kids = Array.from({ length: 30 }, (_, i) => measure("k" + i, true));
  const mean = (list: readonly (readonly [number, number])[], k: 0 | 1): number => list.reduce((n, item) => n + item[k], 0) / list.length;
  assert.ok(adults.every(([heads]) => heads > 6.4 && heads < 8.2), "adult heads: " + adults.map(([h]) => h.toFixed(2)).join(" "));
  assert.ok(kids.every(([heads]) => heads > 5.2 && heads < 6.8), "child heads: " + kids.map(([h]) => h.toFixed(2)).join(" "));
  const ratio = mean(kids, 1) / mean(adults, 1);
  assert.ok(ratio > .62 && ratio < .78, "a child stands " + ratio.toFixed(2) + " of an adult");
});
