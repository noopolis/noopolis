import { test } from "vitest";
import assert from "node:assert/strict";
import { bodyLookResolver } from "@noopolis/model";
import { bodyIdle, isIdlePacked, packIdle, type SceneCamera } from "../layout/index.ts";
import { cityMesh, type CityMesh } from "./city-mesh.ts";
import { lookModel } from "./body-look-models.ts";
import { folded } from "./look-tube.ts";
import { smoothLookMesh } from "./look-smooth.ts";
import { portraitLimit, portraitHeight, robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";

const faces = (meshes: readonly CityMesh[]): number => meshes.reduce((n, mesh) => n + mesh.faces.length, 0);
const normalAt = (mesh: CityMesh, i: number): number[] => Array.from(mesh.normals?.subarray(i * 3, i * 3 + 3) ?? []);
const place = (mesh: CityMesh, i: number): string => mesh.vertices.slice(i * 6, i * 6 + 3).map((v) => v.toFixed(4)).join(",");

// Every vertex's normal, grouped by the place it sits at.
function byPlace(mesh: CityMesh): Map<string, number[][]> {
  const out = new Map<string, number[][]>();
  for (let i = 0; i < mesh.vertices.length / 6; i++) {
    const key = place(mesh, i), list = out.get(key) ?? [];
    list.push(normalAt(mesh, i));
    out.set(key, list);
  }
  return out;
}

test("a rounded part gets one normal per place, and a box keeps its edges", () => {
  const round = cityMesh();
  folded(round, [[0, 0, 0, .1, .1, 0], [0, .05, 0, .12, .12, 0], [0, .1, 0, .1, .1, 0]], "#887766", 16, 0);
  smoothLookMesh(round);
  assert.equal(round.normals?.length, round.vertices.length / 2);
  let shared = 0;
  for (const normals of byPlace(round).values()) {
    if (normals.length < 2) continue;
    shared++;
    for (const n of normals) assert.ok(n.every((v, k) => Math.abs(v - (normals[0]?.[k] ?? 0)) < 1e-6), "a smooth seam");
  }
  assert.ok(shared > 20);
  const box = cityMesh();
  box.box(0, 0, 0, .2, .2, .2, "#887766");
  smoothLookMesh(box);
  const corner = [...byPlace(box).values()].find((normals) => normals.length >= 3);
  assert.ok(corner && new Set(corner.map((n) => n.map((v) => v.toFixed(2)).join())).size >= 3, "each side of a corner keeps its own normal");
});

test("up close a person is drawn afresh: more detail, smooth, and one face per expression", () => {
  const person = lookModel("person", "mara");
  assert.ok(person);
  const near = person.near, close = person.close;
  assert.ok(faces(close) > faces(near) * 2, `close ${faces(close)} near ${faces(near)}`);
  assert.ok([...near, ...close].every((mesh) => mesh.normals?.length === mesh.vertices.length / 2), "near and close are smooth");
  assert.ok(!person.mid.normals, "the crowd's plain model stays flat");
  const shown = (["neutral", "smiling", "worried", "talking"] as const).map((face) => person.face(face));
  assert.ok(shown.every(Boolean));
  assert.equal(new Set(shown).size, 4);
  assert.equal(person.face("neutral"), person.face("neutral"));
  assert.equal(lookModel("person", "mara", "sleeping")?.face("talking"), undefined);
  assert.ok(lookModel("person", "mara", "seated")?.face("smiling"));
  // A dog has no close model of its own: it keeps its near one.
  const dog = lookModel("dog", "rex");
  assert.ok(dog && dog.close === dog.near || dog?.close.every((mesh, i) => mesh === dog.near[i]));
});

test("a walker draws near past 24 px, closest past 144 px with the face its motion shows, for the largest few", () => {
  const looks = bodyLookResolver({ id: "w", people: [{ id: "a", bodyLook: "person" }] });
  const poses = Array.from({ length: portraitLimit + 6 }, (_, i) => ({ id: i ? "p" + i : "a", mode: "walk", at: [i * .01, 0, 0] as [number, number, number], moving: true, stride: .4 }));
  const walkers = trafficInstances(poses, "modern", {}, undefined, bodyLookResolver({ id: "w", people: poses.map((p) => ({ id: p.id, bodyLook: "person" as const })) }));
  const [one] = trafficInstances(poses.slice(0, 1), "modern", {}, undefined, looks);
  const look = one?.body?.look;
  assert.ok(one && look);
  const camera = (scale: number): Pick<SceneCamera, "scale" | "project" | "down" | "w" | "h"> => ({ w: 4000, h: 4000, scale, down: [0, -1, 0],
    project: ([x = 0, y = 0, z = 0]) => ({ x: 2000 + x * scale, y: 2000 - y * scale, depth: z }) });
  const meshes = (scale: number, motion?: unknown): CityMesh[] =>
    (robotBodyFrame(camera(scale), look.mid, null, [one], Infinity, null, motion).traffic ?? []).map((part) => part.mesh);
  const nearScale = 40 / (1.2 * one.scale), closeScale = (portraitHeight + 10) / (1.2 * one.scale);
  assert.deepEqual(meshes(nearScale), [...look.near]);
  assert.deepEqual(meshes(100 / (1.2 * one.scale)), [...look.near]);
  const selected = robotBodyFrame(camera(100 / (1.2 * one.scale)), look.mid, null, [one], Infinity, "a");
  assert.ok(selected.traffic?.some(part => part.mesh === look.face("neutral")));
  assert.deepEqual(meshes(closeScale), [...look.close, look.face("neutral")]);
  const talking = { tick: 1, reducedMotion: false, face: (id: string) => id === "a" ? "talking" : "neutral" };
  assert.deepEqual(meshes(closeScale, talking), [...look.close, look.face("talking")]);
  // A crowd up close: only the largest `portraitLimit` draw their closest model, the rest stay near.
  const crowd = robotBodyFrame(camera(closeScale), look.mid, null, walkers, Infinity).traffic ?? [];
  const closest = new Set(crowd.filter((part) => walkers.some((w) => w.body?.look?.face("neutral") === part.mesh)).map((part) => "id" in part ? part.id : ""));
  assert.equal(closest.size, portraitLimit);
});

test("an idle look comes alive only at detail size, every part on one pose of its clock, and still under reduced motion", () => {
  const looks = bodyLookResolver({ id: "w", people: [{ id: "a", bodyLook: "person" }] });
  const [one] = trafficInstances([{ id: "a", mode: "walk", at: [0, 0, 0], moving: false }], "modern", {}, undefined, looks);
  const look = one?.body?.look;
  assert.ok(one && look);
  const camera = (scale: number): Pick<SceneCamera, "scale" | "project" | "down" | "w" | "h"> => ({ w: 4000, h: 4000, scale, down: [0, -1, 0],
    project: ([x = 0, y = 0, z = 0]) => ({ x: 2000 + x * scale, y: 2000 - y * scale, depth: z }) });
  const parts = (pixels: number, motion: unknown) =>
    robotBodyFrame(camera(pixels / (1.2 * one.scale)), look.mid, null, [one], Infinity, null, motion).traffic ?? [];
  const alive = { tick: 40, idle: 31.5, reducedMotion: false };
  // Far away the body stays its plain figure, with no detail and no pose of its own.
  const far = parts(20, alive), detail = new Set([...look.near, ...look.close]);
  assert.ok(far.length > 0 && far.every((part) => !detail.has(part.mesh) && !isIdlePacked(part.deformation)));
  // Near and close, every part carries the same pose: the one its id and clock give.
  const pose = packIdle(bodyIdle("person", "a", "standing", 31.5));
  for (const pixels of [40, portraitHeight + 10]) {
    const drawn = parts(pixels, alive);
    assert.ok(drawn.length > 1);
    for (const part of drawn) assert.deepEqual([...part.deformation ?? []], pose, `${pixels} px`);
  }
  // Held still, nothing breathes.
  assert.ok(parts(40, { ...alive, reducedMotion: true }).every((part) => !isIdlePacked(part.deformation)));
});

test("a crowd coming close builds its new parts a few a frame, drawing the rest plainer until they are in", () => {
  const poses = Array.from({ length: portraitLimit }, (_, i) => ({ id: "budget" + i, mode: "walk", at: [i * .01, 0, 0] as [number, number, number], moving: true, stride: .4 }));
  const walkers = trafficInstances(poses, "modern", {}, undefined, bodyLookResolver({ id: "w", people: poses.map((p) => ({ id: p.id, bodyLook: "person" as const })) }));
  const scale = (portraitHeight * 1.6) / (1.2 * (walkers[0]?.scale ?? 1));
  const camera: Pick<SceneCamera, "scale" | "project" | "down" | "w" | "h"> = { w: 4000, h: 4000, scale, down: [0, -1, 0],
    project: ([x = 0, y = 0, z = 0]) => ({ x: 2000 + x * scale, y: 2000 - y * scale, depth: z }) };
  const faced = (parts: readonly { mesh: CityMesh }[]): number =>
    parts.filter((part) => walkers.some((w) => w.body?.look?.face("neutral") === part.mesh)).length;
  const first = robotBodyFrame(camera, cityMesh(), null, walkers, Infinity, null, undefined, 0);
  assert.ok(first.pending, "a frame with no budget left leaves bodies waiting");
  let frames = 1, frame = first;
  while (frame.pending && frames < 2000) { frame = robotBodyFrame(camera, cityMesh(), null, walkers, Infinity, null, undefined, 0); frames++; }
  assert.ok(!frame.pending && frames > 2, "each frame builds at least one part until all are in (" + frames + " frames)");
  assert.equal(faced(frame.traffic ?? []), portraitLimit);
});

test("never draws a box fallback (mid) body for people near the camera even when the per-frame build budget is 0", () => {
  const poses = Array.from({ length: 12 }, (_, i) => ({
    id: "near-no-box-" + i, mode: "walk", at: [i * 0.05, 0, 0] as [number, number, number], moving: false, stride: 0,
  }));
  const walkers = trafficInstances(poses, "modern", {}, undefined,
    bodyLookResolver({ id: "w", people: poses.map((p) => ({ id: p.id, bodyLook: "person" as const })) }));
  const scale = (portraitHeight * 1.4) / (1.2 * (walkers[0]?.scale ?? 1));
  const camera: Pick<SceneCamera, "scale" | "project" | "down" | "w" | "h"> = {
    w: 4000, h: 4000, scale, down: [0, -1, 0],
    project: ([x = 0, y = 0, z = 0]) => ({ x: 2000 + x * scale, y: 2000 - y * scale, depth: z }),
  };
  const midMeshes = new Set(walkers.map((w) => w.mesh));
  const first = robotBodyFrame(camera, cityMesh(), null, walkers, Infinity, null, undefined, 0);
  const drawn = first.traffic ?? [];
  assert.ok(drawn.length >= walkers.length, "expected near-camera people to be drawn");
  const boxBodies = drawn.filter((part) => midMeshes.has(part.mesh));
  assert.equal(boxBodies.length, 0, `expected 0 box (mid) bodies near camera, got ${boxBodies.length}`);
});

test("close-up parts are let go once many people have been seen close, and built again when seen again", () => {
  const close = (id: string) => lookModel("person", id)!.close;
  const first = close("memo-first");
  assert.equal(close("memo-first"), first, "held while the cache keeps it");
  for (let i = 0; i < 400; i++) close("memo-" + i);
  assert.notEqual(close("memo-first"), first, "rebuilt after the cache let it go");
});
