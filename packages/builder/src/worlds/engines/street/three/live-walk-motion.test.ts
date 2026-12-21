import assert from "node:assert/strict";
import { test } from "vitest";
import { normalizeLiveFrame } from "../../../core/index.ts";
import { frameTransition } from "../../../../simulation/live/index.ts";
import type { FrameSampler, LiveFrame } from "../../../../simulation/live/index.ts";
import { streetPose } from "./street-movement.ts";
import type { StreetAgent, StreetLocate } from "./street-movement.ts";
import type { StreetRoute } from "../layout/street-router-types.ts";
import { busFootPose } from "../../../shared/layout/index.ts";
import type { BusPlace, FootQueue, SampledPath } from "../../../shared/layout/index.ts";

const fixture = <T>(value: unknown): T => value as T;
const a = [0, .1, 0, 0], corner = [3, .1, 0, Math.PI / 2], curb = [3, .1, 2, Math.PI / 2];
const trip = { id: "courier", from: "home", to: "square", mode: "walk", route: "market", departedAt: 1 };
// The pictures here are partial on purpose: only the fields a walk reads are filled in.
const frame = (tick: number, agent: Record<string, unknown>): LiveFrame => fixture<LiveFrame>({ loop: 0, tick, agents: [agent] });
const locate = fixture<StreetLocate>((siteId: string) => ({ siteId, at: a.slice(0, 3) }));
const router = fixture<StreetRoute>(() => ({ length: 20, at: () => ({ mode: "walk", at: [99, 0, 99], surface: "sidewalk" }) }));
// The first walker of a picture, as the street frame reads it.
const walker = (picture: unknown): StreetAgent => {
  const agent = normalizeLiveFrame(picture)?.agents[0];
  if (!agent) throw new Error("the picture has no walker");
  return agent;
};
const sampled = (sampler: FrameSampler | null): FrameSampler => {
  if (!sampler) throw new Error("no frame between");
  return sampler;
};
// The first walker of an interpolated picture; its `at` as the frame stores it.
const walkerAt = (picture: LiveFrame) => picture.agents[0]?.at;

test("the street picture follows the time of each observed corner and waits at the closed crossing", () => {
  const before = frame(2, { ...trip, progress: .3, at: a });
  const after = frame(3, { ...trip, progress: .6, at: curb, trail: [a, corner, curb, curb],
    trailTimes: [0, .25, .75, 1], navigation: "blocked" });
  const between = sampled(frameTransition(before, after));
  for (const [t, expected] of [[0, [0, .1, 0]], [.25, [3, .1, 0]], [.5, [3, .1, 1]], [.9, curb.slice(0, 3)]] as const) {
    const agent = walker(between(t));
    assert.deepEqual(streetPose(agent, locate, router).at, expected);
    assert.equal(agent.footMoving, t < .75);
  }
  assert.deepEqual(streetPose(walker(after), locate, router).at, curb.slice(0, 3));
  const queued = frame(4, { ...trip, progress: .6, at: curb, navigation: "blocked" });
  assert.deepEqual(walkerAt(sampled(frameTransition(after, queued))(.5)), curb);
  const arrival = frame(5, { id: trip.id, place: "square", arrivalFoot: { at: corner, trail: [curb, corner], trailTimes: [0, 1] } });
  assert.deepEqual(walkerAt(sampled(frameTransition(queued, arrival))(.5))?.slice(0, 3), [3, .1, 1]);
  assert.equal(walker(arrival).place, "square");
});

test("a driver renders the foot approach and exit only in their observed parts of the tick", () => {
  const start = { ...trip, mode: "car", progress: .1, at: a, footStage: "access", footProgress: 0 };
  const end = { ...trip, mode: "car", progress: .8, at: curb, footStage: "egress", footProgress: .4,
    footSegments: [
      { from: 0, to: .25, stage: "access", at: corner, trail: [a, corner], trailTimes: [0, 1] },
      { from: .75, to: 1, stage: "egress", at: curb, trail: [corner, curb], trailTimes: [0, 1] },
    ] };
  const between = sampled(frameTransition(frame(2, start), frame(3, end)));
  assert.deepEqual(walkerAt(between(.125))?.slice(0, 3), [1.5, .1, 0]);
  assert.equal(walker(between(.5)).at, undefined);
  assert.deepEqual(walkerAt(between(.875))?.slice(0, 3), [3, .1, 1]);
});

test("a rider on a detour joins the curb queue only when physically near the stop", () => {
  const sidewalk = fixture<SampledPath>({ length: 10, at: (fraction: number) => ({ at: [fraction * 10, 0, 0] }) });
  const queue = fixture<FootQueue>({ distance: 2, path: { atDistance: (metres: number) => ({ at: [10, 0, metres] }) } });
  const nowhere = {} as BusPlace;
  const far: [number, number, number, number] = [4, 0, 3, 0];
  assert.deepEqual(busFootPose(nowhere, sidewalk, true, .98, 1, queue, far).at, far.slice(0, 3));
  const near = busFootPose(nowhere, sidewalk, true, .99, 1, queue, [9.9, 0, 0, 0]);
  assert.ok(near.at[0] >= 9.9 && near.at[2] > 0 && near.at[2] < 2);
  assert.deepEqual(busFootPose(nowhere, sidewalk, true, 1, 1, queue, [10, 0, 0, 0]).at, [10, 0, 2]);
});

test("a teen stands smaller than an adult and a child stands as a child", () => {
  const standing = walker({ loop: 0, tick: 1, agents: [{ id: "stijn", place: "home" }] });
  const size = (person: { householdRole?: string; age?: number }) => streetPose(standing, locate, router, person, 1);
  const adult = size({ householdRole: "adult" }), teen = size({ age: 15 }), child = size({ householdRole: "child" });
  assert.ok((teen.scale ?? 1) < (adult.scale ?? 1), "a teen's body is smaller");
  assert.ok(child.child && !teen.child && !adult.child, "only a child takes a child's body");
});
