import { test } from "vitest";
import assert from "node:assert/strict";
import { HAIR_STYLES } from "@noopolis/model";
import { cityMesh, type CityMesh } from "./city-mesh.ts";
import { headOf, skullRing } from "./look-person-head.ts";
import { drawBeard, drawHair, drawHat, type Skull } from "./look-person-hair.ts";
import type { HeadShape, Hat } from "./look-person-traits.ts";

const drawn = (draw: (m: CityMesh) => void): CityMesh => {
  const m = cityMesh();
  draw(m);
  return m;
};
const points = (m: CityMesh): number[][] => m.faces.flatMap((face) => face.points.map(([x = 0, y = 0, z = 0]) => [x, y, z]));
const shapes: readonly HeadShape[] = ["round", "oval", "square", "long"];
const hats: readonly Exclude<Hat, "none">[] = ["cap", "beanie", "brim", "flatcap"];

test("every hair style lies on the head, never inside it, on every head shape", () => {
  for (const shape of shapes) for (const soft of [false, true]) {
    const skull: Skull = { age: "adult", shape, soft }, h = headOf("adult", true);
    for (const style of HAIR_STYLES) {
      const hair = drawn((m) => drawHair(m, skull, style, "none"));
      assert.equal(hair.faces.length === 0, style === "bald", style);
      // A ponytail's tie, a bun and braids are fastened into the hair; the sheet under them is checked as "short".
      if (style === "ponytail" || style === "bun" || style === "braids") continue;
      for (const [x = 0, y = 0, z = 0] of points(hair)) {
        // The height on the head's own scale whose ring stands at y.
        let lo = 0, hi = 1;
        for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (skullRing(h, shape, soft, mid)[1] < y) lo = mid; else hi = mid; }
        const t = lo;
        if (t < .3 || t > .94) continue;
        const [cx, , a, b, e] = skullRing(h, shape, soft, t);
        const outside = (Math.abs(x - cx) / a) ** (2 / e) + (Math.abs(z) / b) ** (2 / e);
        assert.ok(outside >= .97, `${style} on a ${shape} head dips into it at t ${t.toFixed(2)}: ${outside.toFixed(3)}`);
      }
    }
  }
});

test("hair under a hat stops at its band and stays inside it", () => {
  const skull: Skull = { age: "adult", shape: "oval", soft: false };
  for (const hat of hats) {
    const cover = points(drawn((m) => drawHat(m, skull, hat))), top = Math.max(...cover.map(([, y = 0]) => y));
    for (const style of HAIR_STYLES) {
      if (style === "bald" || style === "headscarf") continue;
      const own = Math.max(...points(drawn((m) => drawHair(m, skull, style, "none"))).map(([, y = 0]) => y));
      const under = Math.max(...points(drawn((m) => drawHair(m, skull, style, hat))).map(([, y = 0]) => y));
      assert.ok(under < top - .01, `${style} pokes through a ${hat}`);
      if (style !== "ponytail" && style !== "braids" && style !== "balding") assert.ok(under < own - .01, `${style} is not cut under a ${hat}`);
    }
  }
});

test("balding hair tapers naturally from the temples instead of cutting flat across the crown", () => {
  const skull: Skull = { age: "elder", shape: "oval", soft: false };
  const pts = points(drawn((m) => drawHair(m, skull, "balding", "none", true)));
  assert.ok(pts.length > 0);
  // Temple-side front edge stays lower than the back of the fringe and does not spike forward past the ear.
  const frontPts = pts.filter(([x = 0]) => x > -.015);
  const backTop = Math.max(...pts.filter(([x = 0]) => x < -.04).map(([, y = 0]) => y));
  assert.ok(frontPts.length > 0);
  const frontTop = Math.max(...frontPts.map(([, y = 0]) => y));
  assert.ok(backTop > frontTop + .005, `expected balding upper hairline to contour upward toward back (${frontTop.toFixed(4)} vs ${backTop.toFixed(4)})`);
});

test("beards keep below the mouth and off the back of the head", () => {
  const skull: Skull = { age: "adult", shape: "square", soft: false }, h = headOf("adult", true);
  for (const beard of ["stubble", "moustache", "goatee", "beard", "full"] as const) {
    const all = points(drawn((m) => drawBeard(m, skull, beard)));
    assert.ok(all.length > 0, beard);
    assert.ok(all.every(([x = 0]) => x > h.x - h.rx * .4), beard + " wraps the back of the head");
    assert.ok(all.every(([, y = 0]) => y < h.y + .01), beard + " climbs over the eyes");
  }
});
