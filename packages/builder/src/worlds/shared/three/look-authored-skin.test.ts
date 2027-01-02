import { test, vi } from "vitest";
import assert from "node:assert/strict";
import { lookModel, type LookPose } from "./body-look-models.ts";
import { preloadBodyModels } from "./body-models.ts";
import * as person from "./look-authored-person.ts";
import type { WornLook } from "./worn-look.ts";

const dresses: (WornLook | undefined)[] = [undefined, ...(["bag", "basket", "umbrella-open", "umbrella-furled"] as const).map((carry) => ({ carry })), { tray: "full" }];
const poses: LookPose[] = ["standing", "seated", "sleeping"];

test("a person's skeleton and load are known before its body is built, and are the body's own", async () => {
  await preloadBodyModels(["people-near", "people-mid"]);
  const built = vi.spyOn(person, "authoredPerson");
  try {
    for (let i = 0; i < 24; i++) for (const pose of poses) for (const worn of dresses) {
      const model = lookModel("person", "frame-" + i, pose, i % 5 === 0, worn)!, frame = model.frame!;
      assert.equal(built.mock.calls.length, 0, "asking for the skeleton built a body");
      const { skin, carry } = frame, body = model.close[0]!.skin!;
      assert.ok(built.mock.calls.length, "the check no longer sees a body being built");
      assert.deepEqual(skin.rest, body.rest);
      assert.deepEqual(skin.measures, body.measures);
      assert.deepEqual(carry, model.carry);
      built.mockClear();
    }
  } finally { built.mockRestore(); }
});
