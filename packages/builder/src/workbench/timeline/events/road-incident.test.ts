import assert from "node:assert/strict";
import { test } from "vitest";
import { seesIncident } from "../../shared/index.ts";
import { simfileRows } from "./simfile-events.ts";

test("a street accident is a recorded road event with a location and only nearby witnesses", () => {
  const value = { at: [640, -200], minute: 630.5 };
  const event = { kind: "road.accident", payload: { tick: 29, content: "Traffic accident on River Street", value } };
  const [row] = simfileRows({ tick: 30, localMinute: 631, simTime: 450, events: [event], messages: [], actResults: [] }, id => id, false);
  assert.equal(row?.type, "road");
  assert.equal(row?.time, "10:30");
  assert.equal(row?.tick, 29);
  assert.equal(row?.text, event.payload.content);
  assert.deepEqual(row?.location, value.at);
  assert.ok(seesIncident([645, .32, -200], value));
  assert.ok(!seesIncident([660, .32, -200], value));
  assert.ok(!seesIncident(undefined, value));
  assert.ok(!seesIncident([640, .32, -200], { at: ["640", -200] }));
});
