import { test } from "vitest";
import assert from "node:assert/strict";
import { serviceKinds, transportKindOf, transportKinds } from "./transport-kinds.ts";

test("today's trip modes and transit services map onto network and service kinds", () => {
  assert.equal(transportKindOf("Bus"), "bus");
  assert.equal(transportKindOf("Walk"), "walk");
  assert.equal(transportKindOf("rail"), "train");
  assert.equal(transportKindOf("Hovercraft"), undefined);
  assert.deepEqual(transportKinds.bus, { network: "road", service: "line" });
  assert.deepEqual(transportKinds.tram, { network: "rail", service: "line" });
  assert.deepEqual(transportKinds.boat, { network: "water", service: "private" });
  assert.deepEqual(serviceKinds({ buses: {}, rail: { mode: "tram" } }), ["bus", "tram"]);
  assert.deepEqual(serviceKinds({ rail: { mode: "train" } }), ["train"]);
  assert.deepEqual(serviceKinds(undefined), []);
});
