import assert from "node:assert/strict";
import { test } from "vitest";
import { DESKTOP_FACADES, facadeBytes, PHONE_FACADES, planPhotoFacades, type PhotoFacadeTier } from "./photo-facade-plan.ts";
import type { PhotoFacadeAtlasEntry } from "./photo-facade-types.ts";

const sheet = (id: string, x: number): PhotoFacadeAtlasEntry => ({ id, box: [x, x, 0, 0], file: `${id}.webp`, phoneFile: `${id}_sm.webp`, width: 2048, height: 2048 });
const row = (...at: number[]): Map<string, PhotoFacadeAtlasEntry> => new Map(at.map((x) => [`s${x}`, sheet(`s${x}`, x)]));
const none = (): PhotoFacadeTier => "none";

test("sheets are sharp close by, half size up the street and absent beyond", () => {
  const plan = planPhotoFacades(row(0, 15, 60, 120), [0, 0], none, DESKTOP_FACADES);
  assert.deepEqual([...plan], [["s0", "full"], ["s15", "full"], ["s60", "phone"], ["s120", "none"]]);
  const phone = planPhotoFacades(row(0, 60), [0, 0], none, PHONE_FACADES);
  assert.deepEqual([...phone], [["s0", "phone"], ["s60", "none"]]);
});

test("a sheet in memory stays a little longer than it takes to load, then goes", () => {
  const held = (): PhotoFacadeTier => "phone";
  assert.equal(planPhotoFacades(row(100), [0, 0], none, DESKTOP_FACADES).get("s100"), "none");
  assert.equal(planPhotoFacades(row(100), [0, 0], held, DESKTOP_FACADES).get("s100"), "phone");
  assert.equal(planPhotoFacades(row(110), [0, 0], held, DESKTOP_FACADES).get("s110"), "none");
});

test("the farthest sheets go without when the memory is full", () => {
  for (const limits of [DESKTOP_FACADES, PHONE_FACADES]) {
    const atlases = row(...Array.from({ length: 200 }, (_, i) => i / 5)), plan = planPhotoFacades(atlases, [0, 0], () => "full", limits);
    const bytes = [...plan].reduce((sum, [id, tier]) => sum + facadeBytes(atlases.get(id)!, tier), 0), order = [...plan.values()];
    assert.ok(bytes <= limits.bytes && bytes > limits.bytes * 0.9);
    assert.ok(order.lastIndexOf("phone") < order.indexOf("none") && order.lastIndexOf("full") < order.length - 1);
  }
});
