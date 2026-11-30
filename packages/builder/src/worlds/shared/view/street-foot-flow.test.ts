import assert from "node:assert/strict";
import { test } from "vitest";
import { normalizeLiveFrame } from "../../contract/live-frame.ts";
import { footFlowState, pedestrianFlow } from "./street-foot-flow.ts";
import type { FootAgent } from "./street-foot-flow.ts";
import { trafficInstances } from "../three/traffic-models.ts";
import type { TrafficPose } from "../three/traffic-models.ts";

test("walkway directions and queue rings follow the observed bodies on their own floors", () => {
  const pose = (id: string, x: number, y: number, footFlow?: string): TrafficPose => ({ id, mode: "walk", heading: x * .4, scale: .8, at: [x, y, 2], footFlow });
  const actors = [pose("upstairs", 0, 4, "walking"), pose("crossing", 2, .3, "walking"),
    pose("platform", 4, .3, "waiting"), pose("home", 0, 0)];
  const traffic = trafficInstances(actors);
  const marked = pedestrianFlow(traffic);
  const signals = marked.slice(traffic.length);
  assert.deepEqual(marked.slice(0, traffic.length), traffic);
  assert.deepEqual(signals.map(s => s.id), ["@flow/upstairs", "@flow/crossing", "@flow/platform"]);
  for (const [i, signal] of signals.entries()) {
    const source = traffic[i];
    assert.ok(source);
    assert.equal(signal.at, source.at);
    assert.equal(signal.turn, source.turn);
    assert.equal(signal.scale, source.scale);
  }
  assert.equal(signals[0]?.mesh, signals[1]?.mesh);
  assert.notEqual(signals[0]?.mesh, signals[2]?.mesh);
  assert.equal(signals[2]?.mesh, pedestrianFlow(traffic).at(-1)?.mesh);
  assert.equal(normalizeLiveFrame({ physicalWalk: true, agents: [] })?.physicalWalk, true);
  assert.equal(normalizeLiveFrame({ agents: [] })?.physicalWalk, undefined);
});

test("street and building floors mark the observed part of a step and leave seated riders unmarked", () => {
  const foot: FootAgent = { moving: true, at: [1, 2, 3, 0], navigation: "crowded" };
  assert.equal(footFlowState(foot), "waiting");
  assert.equal(footFlowState({ ...foot, footMoving: true }), "walking");
  assert.equal(footFlowState({ ...foot, navigation: "detour", footMoving: false }), "waiting");
  assert.equal(footFlowState({ ...foot, stage: "riding" }), undefined);
  const home: FootAgent & { place: string } = { moving: false, place: "home" };
  assert.equal(footFlowState(home), undefined);
});
