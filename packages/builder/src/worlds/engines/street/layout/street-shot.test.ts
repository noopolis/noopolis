import assert from "node:assert/strict";
import { test } from "vitest";
import { blendPose, clearView, dampPose, nextShot, NO_OFFSET, poseAngles, shotPose, type ShotSubject, type ShotWorld, type Vec3 } from "./street-shot.ts";

const open: ShotWorld = { open: (_x, y) => y > 0 };
// A walker at the origin heading along +z, one unit tall.
const walker: ShotSubject = { at: [0, 0, 0], heading: 0, height: 1 };
const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test("over the shoulder stands behind and above the walker; street level ahead of them at eye height; close-up near", () => {
  const shoulder = shotPose("shoulder", walker, open), street = shotPose("street", walker, open), close = shotPose("closeup", walker, open);
  assert.ok(shoulder.eye[2] < 0 && shoulder.eye[1] > 1, "behind and above");
  assert.ok(shoulder.look[2] > 0, "looks the way the walker goes");
  assert.ok(street.eye[2] > 0 && street.eye[1] < 1.2, "ahead, at eye height");
  assert.ok(dist(close.eye, walker.at) < dist(shoulder.eye, walker.at), "the close-up stands nearer than the shoulder");
  assert.ok(close.fov < street.fov);
});

test("a close-up of two people talking stands side on to them and frames both", () => {
  const pair: ShotSubject = { ...walker, partner: [2, 0, 0] }, pose = shotPose("closeup", pair, open);
  assert.ok(Math.abs(pose.look[0] - .84) < 1e-9, "looks between them, a little nearer the one followed");
  assert.ok(Math.abs(pose.eye[2]) > 2, "from the side of the line between them");
  const indoors = shotPose("closeup", { ...pair, ceiling: 3 }, open);
  assert.ok(indoors.eye[1] > pose.eye[1] && indoors.eye[1] < 3, "indoors it looks down from high in the room, under the ceiling");
});

test("a wall where the eye would stand turns the eye round the subject or brings it closer, never into the wall", () => {
  // A wall filling everything behind the walker (z < -1).
  const wall: ShotWorld = { open: (_x, y, z) => y > 0 && z > -1 };
  const pose = shotPose("shoulder", walker, wall);
  assert.ok(wall.open(...pose.eye), "the eye stands in the open");
  assert.ok(clearView(wall, pose.eye, [0, .8, 0], .22), "and sees the walker");
  assert.ok(pose.turn !== 0 || pose.reach < 1);
  // The last clear pick holds while it stays clear, so the eye does not hop between equal choices.
  assert.deepEqual(shotPose("shoulder", walker, wall, NO_OFFSET, { turn: pose.turn, reach: pose.reach }).eye, pose.eye);
});

test("indoors the eye stays inside the room; boxed in all round it looks down from just above the subject", () => {
  // A room two units wide and tall round the walker.
  const room: ShotWorld = { open: (x, y, z) => Math.abs(x) < 1 && Math.abs(z) < 1 && y > 0 && y < 2 };
  for (const mode of ["shoulder", "street", "closeup"] as const) {
    const pose = shotPose(mode, { ...walker, ceiling: 2 }, room);
    assert.ok(room.open(...pose.eye), `${mode} stays in the room`);
  }
  const shut: ShotWorld = { open: () => false }, boxed = shotPose("shoulder", walker, shut);
  assert.ok(boxed.eye[1] > boxed.look[1] && dist(boxed.eye, boxed.look) < 2);
});

test("the viewer's turn, tilt and zoom move the eye round, up and away from the subject", () => {
  const base = shotPose("shoulder", walker, open);
  const turned = shotPose("shoulder", walker, open, { yaw: Math.PI / 2, tilt: 0, zoom: 1 });
  assert.ok(Math.abs(dist(turned.eye, [0, turned.eye[1], 0]) - dist(base.eye, [0, base.eye[1], 0])) < 1e-9, "turned at the same distance");
  assert.ok(Math.abs(turned.eye[0]) > 1, "to the walker's side");
  assert.ok(shotPose("shoulder", walker, open, { yaw: 0, tilt: .4, zoom: 1 }).eye[1] > base.eye[1]);
  // The axis camera's zoom spans orders of magnitude; the eye moves by its fourth root, within three times.
  const out = shotPose("shoulder", walker, open, { yaw: 0, tilt: 0, zoom: 1 / 16 }), far = shotPose("shoulder", walker, open, { yaw: 0, tilt: 0, zoom: 1e-6 });
  assert.ok(Math.abs(dist(out.eye, [0, .8, 0]) / dist(base.eye, [0, .8, 0]) - 2) < .05);
  assert.ok(dist(far.eye, [0, .8, 0]) <= 3 * dist(base.eye, [0, .8, 0]) + 1e-9);
});

test("a vehicle shot reaches by its length; a platform shot looks along the platform", () => {
  const tram: ShotSubject = { at: [0, 0, 0], heading: 0, height: 1.5, length: 10 };
  assert.ok(dist(shotPose("street", tram, open).eye, tram.at) > 10);
  assert.ok(shotPose("shoulder", tram, open).eye[2] < -5);
  const stop: ShotSubject = { at: [0, 0, 0], heading: 0, height: .7, platform: { walk: [0, 0, 0], ride: [2, 0, 0] } };
  const pose = shotPose("platform", stop, open);
  assert.ok(pose.eye[1] < 1.2, "at the height of someone waiting");
  assert.ok(Math.abs(pose.look[2] - pose.eye[2]) > 5 * Math.abs(pose.look[0] - pose.eye[0]), "looking along the platform");
  // A house front a few units off down one way of the platform: the camera looks the other way, or along the street.
  const housed: ShotWorld = { open: (_x, y, z) => y > 0 && z < 3 };
  const away = shotPose("platform", stop, housed);
  assert.ok(housed.open(...away.eye) && away.look[2] < away.eye[2], "it turns its back on the wall");
});

test("poses blend and damp smoothly toward their target, and angles match the axis camera's", () => {
  const a = { eye: [0, 0, 0] as Vec3, look: [0, 0, -1] as Vec3, fov: 20 }, b = { eye: [10, 0, 0] as Vec3, look: [10, 0, -1] as Vec3, fov: 80 };
  assert.deepEqual(blendPose(a, b, .5).eye, [5, 0, 0]);
  assert.equal(blendPose(a, b, .5).fov, 40, "the field of view in even steps");
  const damped = dampPose(a, b, .1, .35);
  assert.ok(damped.eye[0] > 0 && damped.eye[0] < 10);
  assert.deepEqual(dampPose(a, b, 1, 0).eye, b.eye);
  assert.ok(Math.abs(poseAngles(a).yaw) < 1e-12 && Math.abs(poseAngles(a).tilt) < 1e-12, "looking along -z is yaw 0, level");
  const down = poseAngles({ eye: [0, 1, 1], look: [0, 0, 0], fov: 40 });
  assert.ok(Math.abs(down.tilt - Math.PI / 4) < 1e-9, "a positive tilt looks down");
});

test("the viewer's shot cycle runs sky, shoulder, street, close-up and back", () => {
  assert.deepEqual(["sky", "shoulder", "street", "closeup"].map(m => nextShot(m as "sky")), ["shoulder", "street", "closeup", "sky"]);
  assert.equal(nextShot("sky", true), "closeup");
  assert.equal(nextShot("platform"), "shoulder");
});
