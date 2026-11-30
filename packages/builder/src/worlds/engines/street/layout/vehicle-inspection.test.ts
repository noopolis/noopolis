// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { vehicleDescription, vehicleDisplay, vehicleNames } from "./vehicle-inspection.ts";
import { streetActorAt, streetVehicleAt } from "../three/street-vehicle-picking.ts";
import { sceneCamera as cityCamera } from "../../../shared/layout/scene-camera.ts";
import { trafficInstances } from "../../../shared/three/traffic-models.ts";
import { cityMesh } from "../../../shared/three/city-mesh.ts";

test("the live fleet identifies the driver and distinguishes walking, driving, waiting and parking", () => {
  const display = vehicleDisplay({}), names = vehicleNames({ people: [{ id: "r", name: "Opal" }],
    teams: [{ id: "school", name: "North School" }], outdoorPlaces: [] }, { places: { hut: { label: "Alder House" } } });
  const car = { mode: "drive", vehicleId: "car:r", driver: "r", from: "hut", to: "school" };
  let painted = 0;
  const unsubscribe = display.subscribe(() => painted++);
  const update = item => display.update([item, { mode: "rail" }, { mode: "walk", driver: "r", vehicleId: "car:r" }]);
  const origin = update({ ...car, parked: true, parkingPlace: "hut" });
  assert.equal(origin.vehicles, 2);
  assert.deepEqual([origin.parked, origin.driving, origin.waiting], [1, 0, 0]);
  assert.deepEqual(vehicleDescription(origin.rows[0], names), { name: "Opal", kind: "Car", state: "parked",
    activity: "Parked at Alder House · Driver walking to the car" });
  assert.equal(origin, update({ ...car, parked: true, parkingPlace: "hut", at: [1, 0, 2] }));
  assert.equal(painted, 1, "unchanged rendered states never notify the panel");
  const moving = update(car);
  assert.deepEqual([moving.parked, moving.driving, moving.waiting], [0, 1, 0]);
  assert.equal(vehicleDescription(moving.rows[0], names).activity, "Driving from Alder House to North School");
  const held = update({ ...car, waiting: true });
  assert.deepEqual([held.parked, held.driving, held.waiting], [0, 0, 1]);
  assert.equal(vehicleDescription(held.rows[0], names).activity, "Waiting for space on the way to North School");
  const parked = update({ ...car, parked: true, parkingPlace: "school" });
  assert.match(vehicleDescription(parked.rows[0], names).activity, /Parked at North School · Driver walking in/);
  assert.deepEqual(display.update([]).rows, []);
  unsubscribe();
  display.clear();
  assert.equal(display.read(), null);
});

test("only the visible vehicle surface can identify a car in the street or a cutaway", () => {
  const mesh = cityMesh(), roof = cityMesh(), camera = cityCamera([-4, 4, -4, 4], 4,
    { yaw: 0, tilt: 1, zoom: 1, orbitPan: { x: 0, y: 0 } }, 600, 500, true);
  const car = (id, h = 0, mode = "drive") => trafficInstances([{ id, vehicleId: id, driver: id + "-driver",
    at: [0, h, 0], heading: 0, mode }])[0];
  const base = car("one"), near = car("two", 1.8), cross = camera.project([0, 0, 0]);
  const pick = (items, overlay, at = cross) => streetVehicleAt(mesh, camera, at.x, at.y, overlay, items);
  mesh.ground(0, 0, 7, 7, -.1, "#eeeeee");
  assert.equal(pick([base]), base);
  assert.equal(pick([near, base]), near);
  assert.equal(pick([base, car("train", 1.8, "train")]), null, "a passing train covers the car");
  assert.equal(pick([base], null, camera.project([1.28, 0, .64])), null, "the model radius alone does not hit");
  roof.box(0, 1.1, 0, 4, .5, 4, "#cc7755");
  assert.equal(pick([base], { first: 0, end: 0, layers: [{ mesh: roof, alpha: 1 }] }), null);
  assert.equal(pick([base], { first: 0, end: 0, layers: [{ mesh: roof, alpha: 0 }] }), base);
  const closed = cityMesh();
  closed.ground(0, 0, 4, 4, 1.3, "#776655");
  assert.equal(streetVehicleAt(closed, camera, cross.x, cross.y, null, [base]), null);
  assert.equal(streetVehicleAt(closed, camera, cross.x, cross.y,
    { first: 0, end: closed.vertices.length / 6, layers: [] }, [base]), base);
});

test("the street click picks a walking agent or a sleeper on an uncovered bed", () => {
  const mesh = cityMesh();
  const camera = cityCamera([-3,3,-3,3], 3, { yaw:0, tilt:1, zoom:1, orbitPan:{x:0,y:0} }, 400, 400, true);
  const center = camera.project([0,0,0]);
  for (const posture of ["standing", "sleeping"]) {
    const [agent] = trafficInstances([{ id:"echo", at:[0,0,0], mode:"walk", posture }]);
    assert.equal(streetActorAt(mesh, camera, center.x, center.y, null, [agent])?.body.id, "echo");
    assert.equal(streetVehicleAt(mesh, camera, center.x, center.y, null, [agent]), null);
  }
});
