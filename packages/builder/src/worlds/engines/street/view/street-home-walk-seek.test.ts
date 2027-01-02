import assert from "node:assert/strict";
import { test } from "vitest";
import type { StreetPose } from "../three/street-movement.ts";
import { chairFixture, chairLift, indoorWalk, type HouseRoutineSpot, type Placed, type RollingChair, type WalkFloor } from "../../../shared/layout/index.ts";
import { HomeWalks, homeRequest, type HomeRequest } from "./street-home-walk.ts";

const floor = (index: number): WalkFloor => ({ index, base: 0, sy: 1, hallZ: 0, stairAisle: undefined, aisle: undefined,
  stairs: { at: [3, 0, 0], foot: [2, 0, 0], top: [4, 3, 0] }, passages: [{ room: 0, bounds: [-4, 1, 1, 7], door: [-1, 0, 1] }] });
const inside = { id: "home", floor: 0 }, rest = { kind: "desk" as const, floor: .5, top: .27 };
const anchor: Placed = { at: [-2, 0, 4], inside, household: "home", interiorScale: 1, indoor: indoorWalk({ id: "home", entrance: [-1, 0, 8] }, floor) };
const chair: RollingChair = { name: "office-chair", at: [-3, 0, 2], heading: Math.PI / 2, scale: [1, 1, 1], out: .15, swivel: Math.PI / 2,
  cushion: .5, travel: [.41, .52], back: .2 };
const desk: HouseRoutineSpot = { at: [-3, .134, 2], heading: Math.PI / 2, scale: 1, floorY: 0, aisleX: -1, inside, posture: "seated", room: "bedroom", rest, chair };
const sofa: HouseRoutineSpot = { ...desk, at: [-1, .134, 6], heading: 0, room: "living", rest: { kind: "chair", floor: .5 }, chair: undefined };
const spots = { bedroom: desk, living: sofa };
type Phase = keyof typeof spots;
const base = { id: "resident", mode: "walk", interiorScale: 1 };

// The parts of a pose a seek must land on, the chair as drawn with it.
const shown = (pose: StreetPose) => ({ at: pose.at, heading: pose.heading, posture: pose.posture, moving: pose.moving, step: pose.step,
  passing: pose.passing, sit: pose.sit && { settled: pose.sit.settled, rising: !!pose.sit.rising, stand: pose.sit.stand, facing: pose.sit.facing },
  chair: pose.sit?.chair && chairFixture(pose.sit.chair, pose.sit.roll ?? 0, chairLift(pose.sit)) });

function close(a: unknown, b: unknown, path: string): void {
  if (typeof a === "number" && typeof b === "number") { assert.ok(Math.abs(a - b) < 1e-9, path + ": " + a + " against " + b); return; }
  if (a && b && typeof a === "object" && typeof b === "object") {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)]))
      close((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], path + "." + key);
    return;
  }
  assert.equal(a, b, path);
}

test("a seek into the middle of walking, sitting down on a rolling chair or standing up lands where playing does", () => {
  // Played: seated on the sofa, asked to the desk at tick 10.4, then back to the sofa at tick 30.7, frame by frame.
  const asked = (tick: number): { phase: Phase; since: HomeRequest } => tick < 30.7
    ? { phase: "bedroom", since: { tick: 10.4, from: { place: "home", phase: "living", spot: sofa } } }
    : { phase: "living", since: { tick: 30.7, from: { place: "home", phase: "bedroom", spot: desk } } };
  const played = new HomeWalks(), poses = new Map<number, StreetPose>();
  played.frame(0, 1);
  played.arrive("home", "living", base, anchor, sofa);
  for (let frame = 1; frame <= 60 * 45; frame++) {
    const tick = frame / 60, now = tick < 10.4 ? { phase: "living" as const, since: undefined } : asked(tick);
    played.frame(tick, 1);
    poses.set(frame, played.cached(base.id, "home", now.phase) ?? played.arrive("home", now.phase, base, anchor, spots[now.phase], now.since));
  }
  const seen = { walk: 0, rollOut: 0, sit: 0, rollIn: 0, rise: 0 };
  for (const [frame, pose] of poses) {
    const tick = frame / 60;
    if (tick < 10.5 || frame % 7) continue;
    const roll = pose.sit?.roll ?? 0, settled = pose.sit?.settled;
    const kind = pose.moving ? "walk" : pose.sit?.rising ? "rise" : settled === 0 && roll > 0 ? "rollOut" : settled !== undefined && settled < 1 ? "sit"
      : roll > 0 ? "rollIn" : undefined;
    if (!kind) continue;
    seen[kind]++;
    // Seeked: the view's clock jumps straight to this tick, with only what the schedule asks and since when.
    const seek = new HomeWalks(), now = asked(tick);
    seek.frame(tick, 1);
    close(shown(seek.arrive("home", now.phase, base, anchor, spots[now.phase], now.since)), shown(pose), kind + " at frame " + frame);
  }
  for (const [kind, count] of Object.entries(seen)) assert.ok(count > 2, "the run passes through " + kind);
});

test("seeking after interrupted reversals lands on the exact played sit pose and walking to a door eases smoothly", () => {
  // Seated at desk, called away at 10 (rises through 10..12), called back at 12 (reverses mid-rise to sit), called away at 13 (reverses again).
  const phaseAt = (minute: number): Phase => (minute >= 10 && minute < 12) || (minute >= 13 && minute < 30) ? "living" : "bedroom";
  const schedule = { housePhase: (_h: string, m: number) => phaseAt(m), houseSpot: (_h: string, _id: string, m: number) => spots[phaseAt(m)] };
  const played = new HomeWalks();
  played.frame(0, 1);
  played.arrive("home", "bedroom", base, anchor, desk);
  let targetPose: StreetPose | undefined;
  for (let frame = 1; frame <= 60 * 14; frame++) {
    const tick = frame / 60, phase = phaseAt(tick);
    const since = homeRequest(schedule, "home", base.id, "home", tick, tick, 60, 1);
    played.frame(tick, 1);
    const pose = played.cached(base.id, "home", phase) ?? played.arrive("home", phase, base, anchor, spots[phase], since);
    if (frame === 60 * 13 + 30) targetPose = pose;
  }
  assert.ok(targetPose?.sit && targetPose.sit.settled > 0 && targetPose.sit.settled < 1, "still mid-motion after two reversals");
  const seekTick = (60 * 13 + 30) / 60;
  const seek = new HomeWalks();
  seek.frame(seekTick, 1);
  const req = homeRequest(schedule, "home", base.id, "home", seekTick, seekTick, 60, 1);
  const recon = seek.arrive("home", "living", base, anchor, sofa, req);
  close(shown(recon), shown(targetPose), "post-reversal seek");

  // Rising from a rolling chair and walking to a standing destination eases feet and heading into the arrival pose.
  const walks = new HomeWalks();
  const doorBase = { id: "resident", mode: "walk", at: [-2, 0, 4], heading: 0, inside, interiorScale: 1 };
  walks.frame(0, 1);
  walks.arrive("home", "bedroom", doorBase, anchor, desk);
  let prev: StreetPose | undefined, arrived = false;
  for (let frame = 1; frame <= 60 * 15; frame++) {
    walks.frame(frame / 60, 1);
    const pose = walks.cached(doorBase.id, "home", "day") ?? walks.arrive("home", "day", doorBase, anchor);
    if (prev?.moving && !pose.moving) {
      const dh = Math.abs(Math.atan2(Math.sin((pose.heading ?? 0) - (prev.heading ?? 0)), Math.cos((pose.heading ?? 0) - (prev.heading ?? 0))));
      assert.ok(dh < .25, "heading eases into arrival (" + dh.toFixed(3) + " rad)");
      assert.ok(Math.abs(Number(prev.step ?? 0)) < .15, "step eases to planted feet (" + String(prev.step ?? 0) + ")");
      arrived = true;
      break;
    }
    prev = pose;
  }
  assert.ok(arrived, "arrived at door");
});

test("homeRequest stops at the first change for ordinary household rooms even at 60x speed", () => {
  const plain: HouseRoutineSpot = { ...sofa, rest: { kind: "chair" } };
  let calls = 0;
  const schedule = {
    housePhase: (_h: string, m: number) => { calls++; return m >= 645 ? "living" as const : "kitchen" as const; },
    houseSpot: () => plain,
  };
  const req = homeRequest(schedule, "home", "mara", "home", 645.1, 13.2, 60, 1 / 60);
  assert.ok(req);
  assert.equal(calls, 2);
});

test("an accelerated 60x office rolling-chair trip completes inside the trip and matches cold seeks", () => {
  const officeAnchor: Placed = { at: [-2, 0, 4], inside, interiorScale: 1, indoor: anchor.indoor! };
  const deskAnchor: Placed = { ...officeAnchor, at: [-3, 0, 2], chair };
  const meetingAnchor: Placed = { ...officeAnchor, at: [-1, 0, 6] };
  const officeSpot: HouseRoutineSpot = { ...desk, chair };
  const played = new HomeWalks(), dt60 = 5 / 60;
  played.frame(0, dt60, 0, 5);
  played.arrive("cs-research", "day", base, deskAnchor, officeSpot);
  let maxRoll = 0;
  for (let tick = 1; tick <= 20; tick++) {
    const moving = tick >= 2 && tick <= 16;
    const place = tick >= 2 ? "clank-and-slop/common" : "cs-research";
    const dest = tick >= 2 ? meetingAnchor : deskAnchor;
    const spot = tick >= 2 ? undefined : officeSpot;
    const since: HomeRequest | undefined = moving ? { tick: 1, from: { place: "cs-research", phase: "day", spot: officeSpot, anchor: deskAnchor } } : undefined;
    for (const sub of [.25, .5, .75, 1]) {
      const now = tick - 1 + sub;
      played.frame(now, dt60, 0, 5);
      const p = played.cached(base.id, place, "day") ?? played.arrive(place, "day", base, dest, spot, since);
      if ((p.sit?.roll ?? 0) > maxRoll) maxRoll = p.sit!.roll!;
      const seek = new HomeWalks();
      seek.frame(now, dt60, 0, 5);
      const q = seek.arrive(place, "day", base, dest, spot, since);
      close(shown(p), shown(q), "60x office tick " + now);
    }
  }
  assert.equal(maxRoll, 1, "rolling chair moves out during 60x office departure");
});

test("fast playback can cross three ticks in one picture, a seek still resets the walk", () => {
  const walks = new HomeWalks(() => false);
  walks.frame(0, 5);
  walks.arrive("home", "living", base, anchor, sofa);
  walks.frame(3, 5 / 300, 0, 5);
  assert.equal(walks.cached(base.id, "home", "living")?.posture, "seated");
  walks.frame(6, 5 / 300, 0, 5, true);
  assert.equal(walks.cached(base.id, "home", "living"), undefined);
});
