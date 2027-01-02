import assert from "node:assert/strict";
import { test } from "vitest";
import { eyeCamera, robotPillowOffset } from "../../../shared/layout/index.ts";
import { blendPose, clearView, dampPose, followPose, liftedPose, nextShot, NO_OFFSET, poseAngles, shotPose, shotSees, type ShotSubject, type ShotWorld, type Vec3 } from "./street-shot.ts";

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

test("the drawn eye trails the shot's own round a turn, but never into a wall or behind one", () => {
  // A building filling x > 1, z < -1: the corner the walker has just turned.
  const corner: ShotWorld = { open: (x, y, z) => y > 0 && !(x > 1 && z < -1) };
  const aim = shotPose("shoulder", walker, corner), sees = shotSees("shoulder", walker, corner);
  assert.ok(sees(aim.eye), "the shot's own eye is clear");
  // Still trailing where the walk came from, its damped step stands in the building.
  const behind = { ...aim, eye: [3, aim.eye[1], -3] as Vec3 };
  assert.ok(!sees(dampPose(behind, aim, .05, .35).eye), "damping alone leaves the eye in the building");
  assert.deepEqual(followPose(behind, aim, [0, 0, 0], .05, .35, sees), aim, "so it takes the shot's own eye");
  // In the open it keeps damping, so the eye does not hop.
  const open = { ...aim, eye: [-1, aim.eye[1], -3] as Vec3 }, next = followPose(open, aim, [0, 0, 0], .05, .35, sees);
  assert.ok(sees(open.eye) && dist(next.eye, aim.eye) > 0 && dist(next.eye, aim.eye) < dist(open.eye, aim.eye));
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
  // A house front a few units off down one way of the platform: the camera stands down the other way and looks back.
  const housed: ShotWorld = { open: (_x, y, z) => y > 0 && z < 3 };
  const away = shotPose("platform", stop, housed);
  assert.ok(housed.open(...away.eye) && away.eye[2] < 0 && away.look[2] > away.eye[2], "it stands clear of the wall, facing the stop");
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

// A box of furniture as the solids report it: whether a straight line of sight passes through it.
function box(min: Vec3, max: Vec3): (from: Vec3, to: Vec3) => boolean {
  return (from, to) => {
    let lo = 0, hi = 1;
    for (let k = 0; k < 3; k++) {
      const d = to[k]! - from[k]!;
      if (Math.abs(d) < 1e-12) { if (from[k]! < min[k]! || from[k]! > max[k]!) return false; continue; }
      const a = (min[k]! - from[k]!) / d, b = (max[k]! - from[k]!) / d;
      lo = Math.max(lo, Math.min(a, b));
      hi = Math.min(hi, Math.max(a, b));
    }
    return lo <= hi;
  };
}

test("a platform shot stands on the track side of the shelter and looks past it at the edge and the track", () => {
  const stop: ShotSubject = { at: [0, 0, 0], heading: 0, height: .7, platform: { walk: [0, 0, 0], ride: [2, 0, 0] } };
  // The shelter stands down the platform one way, between the waiting edge and an eye that stood there.
  const sheltered: ShotWorld = { open: (_x, y) => y > 0, blocks: box([-1, 0, -1.4], [.6, 1.6, -1]) };
  const pose = shotPose("platform", stop, sheltered);
  assert.ok(pose.eye[2] > 0, "it looks from the side of the platform the shelter does not hide");
  assert.ok(pose.eye[0] > 0, "it stands toward the track, not behind the shelter's back");
  assert.ok(!sheltered.blocks?.(pose.eye, [0, .56, 0]) && !sheltered.blocks?.(pose.eye, [2, .42, 0]), "it sees the edge and the track");
});

test("a close-up sees the faces: at their own height when nothing is in the way, round a counter that would hide them", () => {
  const indoors: ShotSubject = { ...walker, height: .7, ceiling: 2.4 };
  const level = shotPose("closeup", indoors, { open: (_x, y) => y > 0, blocks: () => false });
  assert.ok(level.eye[1] < 1, "at face height, not from high in the room");
  // Two people at a counter, facing it, with a tall display case on the side their faces turn to.
  const pair: ShotSubject = { ...indoors, at: [-.4, 0, 0], partner: [.4, 0, 0], partnerHeading: 0 };
  const counter: ShotWorld = { open: (_x, y) => y > 0 && y < 2.4, blocks: box([-3, 0, .5], [3, 2.2, .8]) };
  const pose = shotPose("closeup", pair, counter);
  for (const face of [[-.4, .62, 0], [.4, .62, 0]] as Vec3[]) assert.ok(!counter.blocks?.(pose.eye, face), "the counter hides no face");
});

test("over a card along the bottom, a shot turns down so its subject shows in the middle of what stays in sight", () => {
  const level = { eye: [0, 1, 0] as Vec3, look: [0, 1, -10] as Vec3, fov: 60 }, h = 900, inset = 300;
  const lifted = liftedPose(level, h, inset), focal = h / (2 * Math.tan(Math.PI / 6));
  // The old look point now shows inset / 2 pixels above the middle of the screen.
  const { tilt } = poseAngles(lifted);
  assert.ok(Math.abs(Math.tan(tilt) * focal - inset / 2) < 1e-6, "turned down by the angle of half the card");
  assert.ok(Math.abs(dist(lifted.look, lifted.eye) - 10) < 1e-9, "the look keeps its distance");
  assert.deepEqual(liftedPose(level, h, 0), level, "no card, no turn");
});

test("a sleeping resident's pillow stays in the middle half of a phone screen", () => {
  const subject = { ...walker, homePosture: "sleeping", ceiling: 1.65 };
  for (const mode of ["closeup", "street"] as const) {
    const pose = shotPose(mode, subject, open), { yaw, tilt } = poseAngles(pose);
    const camera = eyeCamera(pose.eye, yaw, tilt, pose.fov, 360, 676);
    const head = camera.project([0, .22, robotPillowOffset]);
    assert.ok(head.x > 90 && head.x < 270 && head.y > 169 && head.y < 507);
  }
});
