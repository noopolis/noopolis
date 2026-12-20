import assert from "node:assert/strict";
import { test } from "vitest";
import { addCamera, cameraCanControl, cameraCanView, cameraProblems, cameraRoleOf, installCameraService, pruneCameras, setCameraActive, setDuty, setCameraView, setRolePermission, visibleCameras, type CameraHost } from "./cameras.ts";

const host = (): CameraHost => ({
  teams: [{ id: "station", name: "Police station" }, { id: "bank", name: "Bank" }, { id: "hall", name: "City hall" }],
  people: [{ id: "ana", name: "Ana" }, { id: "bo", name: "Bo" }],
});

test("the board's matrix: operators view and control, dispatchers view, the rest neither", () => {
  const h = host(); installCameraService(h, "station");
  const s = h.cameras!;
  assert.deepEqual([cameraCanView(s, "operator"), cameraCanControl(s, "operator")], [true, true]);
  assert.deepEqual([cameraCanView(s, "dispatcher"), cameraCanControl(s, "dispatcher")], [true, false]);
  assert.deepEqual([cameraCanView(s, "reporter"), cameraCanView(s, "public")], [false, false]);
});

test("a denied observer sees no feed and cannot switch one; the operator can", () => {
  const h = host(); installCameraService(h, "station");
  const bank = addCamera(h, "bank"); addCamera(h, "hall");
  assert.deepEqual(visibleCameras(h.cameras!, "reporter"), []);
  assert.throws(() => setCameraActive(h, bank.id, false, "dispatcher"), /cannot switch/);
  assert.throws(() => setCameraActive(h, bank.id, false, "public"), /cannot switch/);
  assert.equal(h.cameras!.cameras[0]!.active, true, "a refused switch changes nothing");
  setCameraActive(h, bank.id, false, "operator");
  assert.deepEqual(visibleCameras(h.cameras!, "dispatcher").map((c) => c.name), ["City hall"]);
  assert.equal(visibleCameras(h.cameras!, "operator").length, 2, "an operator still sees an off camera, to switch it on");
  h.cameras!.detail = "all";
  assert.equal(visibleCameras(h.cameras!, "dispatcher").length, 2);
});

test("duty roles name people; everyone else is Public; control needs view", () => {
  const h = host(); installCameraService(h, "station");
  setDuty(h, "ana", "operator");
  assert.equal(cameraRoleOf(h.cameras!, "ana"), "operator");
  assert.equal(cameraRoleOf(h.cameras!, "bo"), "public");
  setRolePermission(h, "operator", "view", false);
  assert.equal(cameraCanControl(h.cameras!, "operator"), false);
  assert.throws(() => setDuty(h, "ghost", "operator"), /person of this project/);
});

test("one camera per place, real places only, and removed places and people are pruned", () => {
  const h = host(); installCameraService(h, "station"); addCamera(h, "bank");
  assert.throws(() => addCamera(h, "bank"), /already has a camera/);
  assert.throws(() => addCamera(h, "nowhere"), /place of this project/);
  setDuty(h, "bo", "dispatcher");
  h.teams = h.teams.filter((t) => t.id !== "bank"); h.people = h.people.filter((p) => p.id !== "bo");
  assert.equal(cameraProblems(h).length, 2);
  pruneCameras(h);
  assert.deepEqual(cameraProblems(h), []);
  h.teams = h.teams.filter((t) => t.id !== "station");
  pruneCameras(h);
  assert.equal(h.cameras, undefined);
});

test("cameras survive a save and removing a place or person prunes the station", async () => {
  const { readDesign, writeDesign } = await import("./design-io.ts");
  const { dropNode } = await import("./model.ts");
  const { FORMAT } = await import("./model-schema.ts");
  const s = readDesign(JSON.stringify({ format: FORMAT, society: { id: "t", worldLayout: "buenos-aires-almagro", liveSession: { date: "2020-03-25", startMinute: 1258, simSecondsPerTick: 60, ticks: 12 }, teams: [{ id: "a", groupType: "Household" }], people: [{ id: "p1" }, { id: "p2" }] } }));
  const first = s.teams[0]!;
  s.teams.push({ ...first, id: "b" }, { ...first, id: "c" });
  installCameraService(s, "a");
  addCamera(s, "b");
  addCamera(s, "c");
  setDuty(s, "p1", "operator");
  const again = readDesign(writeDesign(s));
  assert.deepEqual(again.cameras, s.cameras);
  dropNode(again, again.teams.find((t) => t.id === "c")!);
  dropNode(again, again.people.find((p) => p.id === "p1")!);
  assert.deepEqual(again.cameras!.cameras.map((c) => c.placeId), ["b"]);
  assert.deepEqual(again.cameras!.duty, {});
  dropNode(again, again.teams.find((t) => t.id === "a")!);
  assert.equal(again.cameras, undefined, "no station place, no station");
});

test("a camera's view survives a save, and only overhead or desk is accepted", async () => {
  const { readDesign, writeDesign } = await import("./design-io.ts");
  const { FORMAT } = await import("./model-schema.ts");
  const { cameraSchema } = await import("./cameras.ts");
  const s = readDesign(JSON.stringify({ format: FORMAT, society: { id: "t", worldLayout: "buenos-aires-almagro", liveSession: { date: "2020-03-25", startMinute: 1258, simSecondsPerTick: 60, ticks: 12 }, teams: [{ id: "a", groupType: "Household" }], people: [{ id: "p1" }] } }));
  s.teams.push({ ...s.teams[0]!, id: "b" });
  installCameraService(s, "a");
  const camera = addCamera(s, "b");
  camera.view = "desk";
  assert.equal(readDesign(writeDesign(s)).cameras?.cameras[0]?.view, "desk");
  assert.equal(cameraSchema.safeParse({ ...camera, view: "overhead" }).success, true);
  assert.equal(cameraSchema.safeParse({ ...camera, view: "fisheye" }).success, false);
  assert.equal(cameraSchema.safeParse({ id: "x", name: "X", placeId: "b", active: true }).success, true, "no view means overhead");
});

test("a camera's view is set and cleared; overhead is saved as no view, other cameras keep theirs", () => {
  const h = host();
  installCameraService(h, "station");
  const bank = addCamera(h, "bank"), hall = addCamera(h, "hall");
  setCameraView(h, bank.id, "desk");
  setCameraView(h, hall.id, "desk");
  assert.equal(h.cameras?.cameras[0]?.view, "desk");
  setCameraView(h, bank.id, "overhead");
  assert.equal("view" in (h.cameras?.cameras[0] ?? {}), false, "overhead is the default, not a saved value");
  assert.equal(h.cameras?.cameras[1]?.view, "desk");
  assert.throws(() => setCameraView(h, "nope", "desk"), /does not exist/);
});
