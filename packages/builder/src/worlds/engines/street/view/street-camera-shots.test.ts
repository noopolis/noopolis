import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { streetLocator, streetNavigation } from "../../../shared/layout/index.ts";
import { loadStreetData, streetContext } from "../layout/street-paths-context.ts";
import { NO_OFFSET, type ShotSubject } from "../layout/street-shot.ts";
import type { ShotRoom } from "../layout/street-shot-world.ts";
import { cameraShots } from "./street-camera-shots.ts";
import { streetCameraModes, type StreetCameraDeps } from "./street-camera-modes.ts";

vi.mock("./street-shot-switch.ts", () => ({ shotSwitch: () => ({ show() {} }) }));
vi.mock("./first-person-input.ts", () => ({ firstPersonInput: () => ({ clear() {} }) }));
afterEach(() => vi.unstubAllGlobals());

test("a resting camera reuses its clear angle until the person or viewer moves", () => {
  const shots = cameraShots(), room = { building: {}, floor: 0 } as ShotRoom;
  const subject: ShotSubject = { at: [0, 0, 0], height: 1, heading: 0, ceiling: 2, homePosture: "standing" };
  let checks = 0;
  const aim = (yaw = 0) => shots.aim("closeup", subject, room, { ...NO_OFFSET, yaw }, .1,
    () => { checks++; return { open: () => true }; }, () => {}, false)!;
  const first = aim();
  for (let i = 0; i < 30; i++) assert.deepEqual(aim(), first);
  assert.equal(checks, 1);
  assert.notDeepEqual(aim(.4).eye, first.eye);
  subject.at = [3, 0, 2];
  assert.notDeepEqual(aim(.4).look, first.look);
  assert.equal(checks, 3);
});

test("Follow selects a close-up only at home, cuts on room changes and respects manual shots", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, home = city.places.get("home-mara-julian")!;
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const spot = (minute: number) => locate.houseSpot(home.id, "julian", minute)!;
  let person = spot(765), place: string | undefined;
  vi.stubGlobal("window", new EventTarget());
  const queued = new Map<number, () => void>();
  let next = 0, paints = 0;
  vi.stubGlobal("cancelAnimationFrame", (id: number) => queued.delete(id));
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => { queued.set(++next, fn); return next; });
  const ui = { yaw: 0, tilt: .4, zoom: 1, orbitPan: { x: 0, y: 0 } } as StreetCameraDeps["ui"];
  const draw = () => { paints++; return camera.view(360, 780, () => assert.fail("unexpected glide")); };
  const camera = streetCameraModes({
    pane: { dataset: {}, toggleAttribute() {} } as unknown as HTMLElement, ui,
    city: { residentScale: city.residentScale } as StreetCameraDeps["city"], people: ["julian"],
    building: id => id === "office" ? { ...home.building, kind: "office" } : home.building,
    camera: () => undefined, floor: () => undefined, interrupt() {}, draw, vehicles: () => new Map(),
    trackingPose: () => person, agentPose: () => undefined, signal: new AbortController().signal,
    follow: { active: true, selection: () => undefined, follow() {}, stop() {}, dismissInterior() {},
      entry: () => ({ id: "julian", name: "Julián", type: "agent" }), place: () => place ? { id: place, floor: home.floor } : undefined },
  });
  const view = () => camera.view(360, 780, () => assert.fail("unexpected glide"));
  assert.equal(camera.startHome(), false);
  place = "office";
  assert.equal(camera.startHome(), false);
  assert.equal(camera.mode, "sky");
  place = home.building.id;
  assert.ok(camera.startHome());
  // A city update queued before Follow also draws the new camera. Its shot must not paint twice.
  assert.equal(queued.size, 1);
  const kitchen = draw()!.perspective!.eye;
  for (const draw of queued.values()) draw();
  assert.equal(paints, 1);
  assert.deepEqual(view()!.perspective!.eye, kitchen);
  person = spot(870);
  const bedroom = view()!.perspective!.eye;
  assert.notDeepEqual(bedroom, kitchen);
  assert.equal(camera.gliding, false);
  assert.deepEqual(view()!.perspective!.eye, bedroom);
  place = undefined;
  assert.equal(view(), undefined);
  place = home.building.id;
  assert.ok(camera.startHome());
  camera.shot("street");
  person = spot(1245);
  assert.ok(view()?.perspective);
  assert.equal(camera.mode, "street");
  camera.shot("sky", true);
  person = spot(870);
  assert.equal(view(), undefined);
  assert.equal(camera.mode, "sky");
  assert.ok(camera.startHome());
  ui.zoom *= 2;
  view();
  place = undefined;
  assert.ok(view()?.perspective);
  assert.equal(camera.mode, "closeup");
});

test("the phone lens refits on resize, rests between frames and keeps the viewer's zoom", () => {
  const shots = cameraShots(), room = { building: {}, floor: 0 } as ShotRoom;
  const subject: ShotSubject = { at: [0, 0, 0], height: 1, heading: 0, homePosture: "seated" };
  let checks = 0;
  const view = (w: number, zoom = 1) => shots.aim("closeup", subject, room, { ...NO_OFFSET, zoom }, 1,
    () => { checks++; return { open: () => true }; }, () => {}, false, w, 720)!;
  const desktop = view(1440), phone = view(360);
  assert.ok(phone.fov > desktop.fov);
  assert.deepEqual(phone.eye, desktop.eye);
  assert.equal(view(360), phone);
  assert.equal(checks, 2);
  const closer = view(360, 2);
  assert.equal(closer.fov, phone.fov);
  assert.notDeepEqual(closer.eye, phone.eye);
});
