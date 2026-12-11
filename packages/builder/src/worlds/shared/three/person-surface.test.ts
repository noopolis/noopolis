import assert from "node:assert/strict";
import { beforeAll, test } from "vitest";
import { bone } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { preloadBodyModels } from "./body-models.ts";

beforeAll(async () => preloadBodyModels(["people-mid", "people-near"]));

test("only close people carry grain, skin tone and roughness in the surface atlas", () => {
  const look = lookModel("person", "walk-29")!;
  assert.ok([look.mid, ...look.near].every((part) => !part.surfaceData));
  const finishes = new Set<number>();
  let warm = 0, cool = 0, gloss = 0, matte = 0;
  for (const mesh of look.close) {
    const data = mesh.surfaceData;
    if (!data) continue;
    assert.equal(data.length, mesh.vertexCount * 4);
    assert.ok(data.every(Number.isFinite));
    for (let i = 0; i < data.length; i += 4) {
      const finish = data[i + 3]!, roughness = data[i + 2]!;
      finishes.add(finish);
      if (finish <= -1.8) continue;
      if (finish < -1.3) warm++;
      if (finish > -.9) cool++;
      if (roughness < .5) gloss++;
      if (roughness > .58) matte++;
    }
  }
  assert.ok(finishes.has(-2) && finishes.has(-3), "hair and clothing");
  assert.ok(warm && cool && gloss && matte, "skin colour and gloss must both vary");
});

test("lips keep their colour and only the lower lip follows the jaw across seated and child fits", () => {
  for (const id of ["walk-0", "walk-3", "walk-29", "walk-186"]) for (const pose of ["standing", "seated"] as const) {
    const face = lookModel("person", id, pose, id === "walk-0")!.face("talking")!;
    const surface = face.surfaceData!, rig = face.skin!.buffer!;
    assert.equal(surface.length, face.vertexCount * 4);
    assert.equal(rig.length, face.vertexCount * 2);
    let fixed = 0, moving = 0;
    for (let i = 0; i < face.vertexCount; i++) {
      if (surface[i * 4 + 3] !== -5) continue;
      const second = rig[2 * i + 1]!;
      assert.equal(rig[2 * i], bone.head);
      assert.equal(Math.floor(second), bone.jaw);
      if (second === bone.jaw) fixed++;
      if (second > bone.jaw + .8) moving++;
    }
    assert.ok(fixed > 50 && moving > 50, id + " " + pose);
  }
});
