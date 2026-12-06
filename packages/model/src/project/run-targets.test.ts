import assert from "node:assert/strict";
import { test } from "vitest";
import { defaultRunTargets, RUN_TARGETS_FORMAT, validateRunTargets } from "./run-targets.ts";

test("defaultRunTargets validates and starts with local selected", () => {
  const defaults = defaultRunTargets();
  assert.equal(defaults.selectedTargetId, "local");
  assert.deepEqual(validateRunTargets(defaults), defaults);
  assert.deepEqual(defaults.targets.map((t) => t.kind), ["lan", "cloud"]);
});

test("validateRunTargets rejects duplicate or reserved ids and falls back to local selection", () => {
  assert.throws(() => validateRunTargets({
    format: RUN_TARGETS_FORMAT,
    selectedTargetId: "local",
    targets: [{ id: "local", name: "Override", kind: "lan", host: "192.168.1.42", detail: "GPU" }],
  }));
  const normalized = validateRunTargets({
    format: RUN_TARGETS_FORMAT,
    selectedTargetId: "missing-id",
    targets: [{ id: "lan-4090", name: "Studio GPU", kind: "lan", host: "192.168.1.42", detail: "RTX 4090" }],
  });
  assert.equal(normalized.selectedTargetId, "local");
});
