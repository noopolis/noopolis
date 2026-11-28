import assert from "node:assert/strict";
import test from "node:test";
import { normalizeLiveFrame } from "./live-frame.js";
import { pedestrianFlow } from "./street-foot-flow.js";
import { trafficInstances } from "./traffic-models.js";

test("walkway directions and queue rings follow the observed bodies on their own floors", () => {
  const pose = (id, x, y, footFlow) => ({ id, mode: "walk", heading: x * .4, scale: .8, at: [x, y, 2], footFlow });
  const actors = [pose("upstairs", 0, 4, "walking"), pose("crossing", 2, .3, "walking"),
    pose("platform", 4, .3, "waiting"), pose("home", 0, 0)];
  const traffic = trafficInstances(actors);
  const marked = pedestrianFlow(traffic, id => actors.find(a => a.id === id));
  const signals = marked.slice(traffic.length);
  assert.deepEqual(marked.slice(0, traffic.length), traffic);
  assert.deepEqual(signals.map(s => s.id), ["@flow/upstairs", "@flow/crossing", "@flow/platform"]);
  for (const [i, signal] of signals.entries()) {
    assert.equal(signal.at, traffic[i].at);
    assert.equal(signal.turn, traffic[i].turn);
    assert.equal(signal.scale, traffic[i].scale);
  }
  assert.equal(signals[0].mesh, signals[1].mesh);
  assert.notEqual(signals[0].mesh, signals[2].mesh);
  assert.equal(signals[2].mesh, pedestrianFlow(traffic, () => ({ footFlow: "waiting" })).at(-1).mesh);
  assert.equal(normalizeLiveFrame({ physicalWalk: true, agents: [] }).physicalWalk, true);
  assert.equal(normalizeLiveFrame({ agents: [] }).physicalWalk, undefined);
});
