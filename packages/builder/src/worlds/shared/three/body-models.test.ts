import { test } from "vitest";
import assert from "node:assert/strict";
import { bodyMesh, bodyModels, bodyModelsVersion, loadedBodyModels, preloadBodyModels } from "./body-models.ts";
import { lookModel } from "./body-look-models.ts";
import { trafficInstances } from "./traffic-models.ts";
import { trafficPoint } from "../layout/index.ts";
import { authoredSizes } from "./look-pets.ts";
import type { GlbMesh } from "./body-glb.ts";
import { cityMesh, type CityMesh } from "./city-mesh.ts";
import { robotBodyFrame } from "./robot-body-render.ts";

const animals = Object.keys(authoredSizes) as (keyof typeof authoredSizes)[];
const poses = ["standing", "lying", "sleeping"] as const;
const files = ["far", ...animals];
test("small horses share the crowd mesh and reserve close coats for the foreground", async () => {
  await preloadBodyModels(["far", "horse"]);
  const horses = trafficInstances(["bay", "chestnut"].map((id) => ({ id, mode: "walk", at: [0, 0, 0] as const })),
    "modern", {}, undefined, () => "horse");
  function draw(scale: number) {
    return robotBodyFrame({ scale, w: 600, h: 600, down: [0, -1, 0], project: () => ({ x: 300, y: 300, depth: 0 }) },
      cityMesh(), null, horses, Infinity).traffic!;
  }
  const crowd = draw(26);
  assert.equal(crowd.length, 2);
  assert.ok(crowd.every((item) => item.mesh === horses[0]!.body!.look!.mid));
  assert.ok(draw(120).every((item) => !!item.mesh.surfaceData));
});
const faces = (meshes: readonly CityMesh[]): number => meshes.reduce((n, mesh) => n + mesh.faces.length, 0);

// Each vertex of a mesh's part as [x, y, z].
function partPoints(mesh: GlbMesh, part: string): [number, number, number][] {
  const index = mesh.parts.indexOf(part), out: [number, number, number][] = [];
  for (let v = 0; v < mesh.partOf.length; v++) {
    if (mesh.partOf[v] === index) out.push([mesh.positions[v * 3] ?? 0, mesh.positions[v * 3 + 1] ?? 0, mesh.positions[v * 3 + 2] ?? 0]);
  }
  return out;
}

test("every animal's file holds each pose close up and far, at the size and leg height the looks draw it", async () => {
  await preloadBodyModels(files);
  const far = loadedBodyModels("far");
  assert.ok(far);
  const sizes = far.extras["bodies"] as Record<string, { scale: number; legs: number }> | undefined;
  for (const animal of animals) {
    const own = loadedBodyModels(animal);
    assert.ok(own, animal);
    // The looks scale and walk an animal before its file is in, so their table must match what the build wrote.
    const [scale, legs] = authoredSizes[animal];
    assert.deepEqual(sizes?.[animal], { scale, legs }, animal + " sizes match the build");
    assert.deepEqual(own.extras, { scale, legs }, animal + " file sizes match the build");
    for (const pose of poses) {
      const near = bodyMesh(own, pose + "/near"), mid = bodyMesh(far, animal + "/" + pose + "/mid");
      assert.ok(near && mid, animal + " " + pose);
      // The crowd ceiling the look models keep (body-look-models.test.ts).
      assert.ok(mid.indices.length / 3 < 420, animal + " " + pose + " stays light far away");
      assert.ok(near.indices.length > mid.indices.length * 4, animal + " " + pose + " is detailed close up");
      assert.ok(Math.min(...partPoints(near, "foot").map((p) => p[1])) > -.02, animal + " " + pose + " rests on the ground");
    }
  }
});

test("a standing animal's four paws sit under its legs, front ahead and hind behind, apart left and right", async () => {
  await preloadBodyModels(animals);
  for (const animal of animals) {
    const mesh = bodyMesh(loadedBodyModels(animal), "standing/near");
    assert.ok(mesh, animal);
    const legs = authoredSizes[animal][1], feet = partPoints(mesh, "foot");
    // Nothing of the body hangs into the legs' swing.
    const belly = Math.min(...partPoints(mesh, "body").map((p) => p[1]));
    assert.ok(belly > legs * .6, animal + " body clears its legs");
    // The walk swings what lies below the leg height by quarter (body-gait.ts): each quarter needs its own paw.
    for (const ahead of [1, -1]) for (const side of [1, -1]) {
      const paw = feet.filter(([x, , z]) => Math.sign(x) === ahead && Math.sign(z) === side);
      assert.ok(paw.length > 8, animal + " has a paw at " + ahead + "," + side);
      assert.ok(Math.max(...paw.map((p) => p[1])) < legs * .75, animal + " paw stays in the lower leg");
    }
  }
});

test("close faces have nostrils, sleeping eyes have shut lids, and cats have whiskers", async () => {
  await preloadBodyModels(animals);
  for (const animal of animals) {
    const own = loadedBodyModels(animal);
    const awake = bodyMesh(own, "standing/near")!, asleep = bodyMesh(own, "sleeping/near")!;
    assert.ok(awake.parts.includes("nostril") && awake.parts.includes("glint"), animal);
    assert.ok(asleep.parts.includes("pupil") && !asleep.parts.includes("glint") && !asleep.parts.includes("eye"), animal);
    if (animal === "cat") assert.ok(partPoints(awake, "whisker").length >= 24);
  }
});

test("the cat keeps a short muzzle, a small nose and two raised ear tips in every pose", async () => {
  await preloadBodyModels(["cat"]);
  const cat = loadedBodyModels("cat");
  for (const pose of poses) {
    const mesh = bodyMesh(cat, pose + "/near")!;
    const head = partPoints(mesh, "head"), nose = partPoints(mesh, "nose"), ears = partPoints(mesh, "ear");
    const width = Math.max(...head.map((p) => Math.abs(p[2]))) * 2;
    const crown = Math.max(...head.map((p) => p[1]));
    assert.ok(width > 0 && nose.length > 0);
    assert.ok(Math.max(...nose.map((p) => Math.abs(p[2]))) < width * .1, pose + " nose is under a fifth of head width");
    const forward = Math.max(...nose.map((p) => p[0])) - Math.max(...head.map((p) => p[0]));
    assert.ok(forward > 0 && forward < width * .04, pose + " nose sits at the whisker pads");
    for (const side of [-1, 1]) {
      assert.ok(ears.some(([, y, z]) => y > crown + width * .16 && z * side > width * .38), pose + " ear " + side);
    }
  }
});

test("the looks draw the authored animals once their files are in, light enough for crowds", async () => {
  await preloadBodyModels(files);
  assert.ok(bodyModels("far") && bodyModelsVersion() > 0);
  for (const look of ["dog", "cat", "horse"] as const) {
    const model = lookModel(look, "agent-7");
    assert.ok(model, look);
    const glbs = (["standing", "sleeping"] as const).map((pose) => lookModel(look, "agent-7", pose));
    assert.ok(glbs.every(Boolean), look + " poses");
    // An authored near model holds thousands of faces; the stand-ins hold a few hundred.
    assert.ok(faces(model.near) > 1500, look + " draws its authored model close up: " + faces(model.near));
    assert.ok(faces([model.mid, ...model.parts]) < 420, look + " stays light for crowds");
    const near = model.near[0]!;
    assert.equal(near.surfaceData?.length, near.vertexCount * 4);
    assert.ok(near.normals?.every(Number.isFinite));
    assert.ok(!model.mid.surfaceData);
  }
});

test("the horse reaches 1.6 m at its withers and tracks distance even when the robot swing is zero", async () => {
  await preloadBodyModels(["far", "horse"]);
  const withers = Math.max(...partPoints(bodyMesh(loadedBodyModels("horse"), "standing/near")!, "body")
    .filter(([x]) => x >= .14 && x <= .19).map(([, y]) => y));
  assert.ok(Math.abs(withers * authoredSizes.horse[0] * 1.445 - 1.6) < .04);
  const contact = (distance: number) => {
    const [walker] = trafficInstances([{ id: "bay", mode: "walk", at: [distance, 0, 0], moving: true, step: 0, groundDistance: distance }],
      "modern", {}, undefined, () => "horse");
    assert.ok(walker && walker.step >= 2);
    return trafficPoint([-.27, 0, -.086], { ...walker, turn: [1, 0] })[0]!;
  };
  assert.ok(Math.abs(contact(.01) - contact(.11)) < 1e-7);
});

test("the street plants each cat's rear paw as the camera sees the close or distant mesh", async () => {
  await preloadBodyModels(["far", "cat"]);
  const contact = (distance: number, close: boolean) => {
    const [walker] = trafficInstances([{ id: "tabby", mode: "walk", at: [distance, 0, 0], moving: true, step: 0, groundDistance: distance }],
      "modern", {}, undefined, () => "cat");
    assert.ok(walker?.body?.look && walker.step >= 2);
    const mesh = close ? walker.body.look.near[0]! : walker.body.look.mid;
    return trafficPoint([-.288, 0, -.065], { ...walker, mesh, turn: [1, 0] });
  };
  for (const close of [false, true]) {
    const heel = contact(0, close);
    for (let i = 1; i <= 12; i++) {
      const at = contact(i * .01, close);
      assert.ok(Math.abs(at[0] - heel[0]) < 1e-6 && at[1] < 1e-6);
    }
  }
});

test("every close street dog loads its fitted head and keeps a separate low cost crowd body", async () => {
  await preloadBodyModels(files);
  for (const name of animals.filter(n=>n !== "horse" && n !== "cat")) {
    const dog = bodyMesh(loadedBodyModels(name),"street/near");
    assert.ok(dog && dog.indices.length > 30000, name);
    assert.ok(dog.fields.every(Number.isFinite));
    assert.ok(dog.positions.every(Number.isFinite));
  }
  const model = lookModel("dog","park-dog.test")!;
  assert.ok(model.near[0]!.vertexCount > 30000);
  assert.ok(model.mid.vertexCount < 1260);
});
