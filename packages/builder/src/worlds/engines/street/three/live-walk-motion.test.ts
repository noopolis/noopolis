// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { normalizeLiveFrame } from "../../../contract/live-frame.ts";
import { frameTransition } from "../../../../simulation/live/index.ts";
import { streetPose } from "./street-movement.ts";
import { busFootPose } from "../../../shared/layout/street-bus-walk.ts";

const a = [0, .1, 0, 0], corner = [3, .1, 0, Math.PI / 2], curb = [3, .1, 2, Math.PI / 2];
const trip = { id: "courier", from: "home", to: "square", mode: "walk", route: "market", departedAt: 1 };
const frame = (tick, agent) => ({ loop: 0, tick, agents: [agent] });
const locate = siteId => ({ siteId, at: a.slice(0, 3) });
const router = () => ({ length: 20, at: () => ({ mode: "walk", at: [99, 0, 99], surface: "sidewalk" }) });

test("the street picture follows the time of each observed corner and waits at the closed crossing", () => {
  const before = frame(2, { ...trip, progress: .3, at: a });
  const after = frame(3, { ...trip, progress: .6, at: curb, trail: [a, corner, curb, curb],
    trailTimes: [0, .25, .75, 1], navigation: "blocked" });
  const between = frameTransition(before, after);
  for (const [t, expected] of [[0, [0, .1, 0]], [.25, [3, .1, 0]], [.5, [3, .1, 1]], [.9, curb.slice(0, 3)]]) {
    const agent = normalizeLiveFrame(between(t)).agents[0];
    assert.deepEqual(streetPose(agent, locate, router).at, expected);
    assert.equal(agent.footMoving, t < .75);
  }
  assert.deepEqual(streetPose(normalizeLiveFrame(after).agents[0], locate, router).at, curb.slice(0, 3));
  const queued = frame(4, { ...trip, progress: .6, at: curb, navigation: "blocked" });
  assert.deepEqual(frameTransition(after, queued)(.5).agents[0].at, curb);
  const arrival = frame(5, { id: trip.id, place: "square", arrivalFoot: { at: corner, trail: [curb, corner], trailTimes: [0, 1] } });
  assert.deepEqual(frameTransition(queued, arrival)(.5).agents[0].at.slice(0, 3), [3, .1, 1]);
  assert.equal(normalizeLiveFrame(arrival).agents[0].place, "square");
});

test("a driver renders the foot approach and exit only in their observed parts of the tick", () => {
  const start = { ...trip, mode: "car", progress: .1, at: a, footStage: "access", footProgress: 0 };
  const end = { ...trip, mode: "car", progress: .8, at: curb, footStage: "egress", footProgress: .4,
    footSegments: [
      { from: 0, to: .25, stage: "access", at: corner, trail: [a, corner], trailTimes: [0, 1] },
      { from: .75, to: 1, stage: "egress", at: curb, trail: [corner, curb], trailTimes: [0, 1] },
    ] };
  const between = frameTransition(frame(2, start), frame(3, end));
  assert.deepEqual(between(.125).agents[0].at.slice(0, 3), [1.5, .1, 0]);
  assert.equal(normalizeLiveFrame(between(.5)).agents[0].at, undefined);
  assert.deepEqual(between(.875).agents[0].at.slice(0, 3), [3, .1, 1]);
});

test("a rider on a detour joins the curb queue only when physically near the stop", () => {
  const sidewalk = { length: 10, at: fraction => ({ at: [fraction * 10, 0, 0] }) };
  const queue = { distance: 2, path: { atDistance: metres => ({ at: [10, 0, metres] }) } };
  const far = [4, 0, 3, 0];
  assert.deepEqual(busFootPose({}, sidewalk, true, .98, 1, queue, far).at, far.slice(0, 3));
  const near = busFootPose({}, sidewalk, true, .99, 1, queue, [9.9, 0, 0, 0]);
  assert.ok(near.at[0] >= 9.9 && near.at[2] > 0 && near.at[2] < 2);
  assert.deepEqual(busFootPose({}, sidewalk, true, 1, 1, queue, [10, 0, 0, 0]).at, [10, 0, 2]);
});
