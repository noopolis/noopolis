import assert from "node:assert/strict";
import { test } from "vitest";
import { liftBodyId, liftServiceId, liftStopId, parseLiftService, parseLiftStopFloor } from "./street-lift-service.ts";

test("lift service and stop identifiers round-trip cleanly", () => {
  const id = liftServiceId("fernsehturm", "main-lift");
  assert.equal(id, "lift/fernsehturm/main-lift");
  assert.deepEqual(parseLiftService(id), { building: "fernsehturm", liftId: "main-lift" });
  assert.equal(parseLiftService("bus-line/1"), undefined);
  assert.equal(parseLiftService(undefined), undefined);

  assert.equal(liftBodyId("fernsehturm", "main-lift"), "lift-fernsehturm-main-lift");
  assert.equal(liftStopId(0), "floor-0");
  assert.equal(parseLiftStopFloor("floor-0"), 0);
  assert.equal(parseLiftStopFloor("floor-2"), 2);
  assert.equal(parseLiftStopFloor("stop-1"), undefined);
});
