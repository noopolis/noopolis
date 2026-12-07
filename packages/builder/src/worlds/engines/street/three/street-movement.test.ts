import assert from "node:assert/strict";
import { test } from "vitest";
import { streetServices } from "./street-movement.ts";

test("street services stay hidden until a traffic distance is known", () => {
  assert.deepEqual(streetServices({ services: [] }, undefined, 1), []);
});
