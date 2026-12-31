import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "vitest";
import { SHOP_CELL, SHOP_KINDS, SHOP_SIGNS, SHOP_VARIANTS, shopCode, shopNight } from "../layout/index.ts";
import { facadeDetailedFragmentShader, facadeDetailedVertexShader, facadeFragmentShader, facadeVertexShader } from "./facade-shader.ts";
import type { SceneFrame } from "./scene-frame.ts";
import { SHOP_PAGE, shopCells, shopFrontsOf, shopPages, ShopSurface } from "./shop-surface.ts";

const { fronts } = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../../../registry/cities/berlin/shops.json"), "utf8")) as { fronts: number[] };
const rows = Array.from({ length: fronts.length / 5 }, (_, i) => fronts.slice(i * 5, i * 5 + 5) as [number, number, number, number, number]);

test("a shop is found half a unit behind its wall and nowhere before it", () => {
  const code = shopCode("cafe", 3), bounds = [0, 40, 0, 40] as const;
  // From west to east with the house to the north, which is left of the way.
  const { data, width } = shopCells([code, 100, 200, 160, 200], bounds), at = (x: number, z: number): number => data[(Math.floor(z / SHOP_CELL) * width + Math.floor(x / SHOP_CELL)) * 4]!;
  for (const x of [10.5, 13, 15.5]) {
    assert.equal(at(x, 19.45), code);
    assert.equal(at(x, 20.5), 0);
  }
  assert.equal(at(8, 19.45), 0);
  assert.equal(at(18, 19.45), 0);
});

test("Berlin's shops are of known kinds, and no two next to each other look the same", () => {
  assert.ok(rows.length > 3000);
  let run = 0, changes = 0;
  rows.forEach(([code, x0, z0, x1, z1], i) => {
    const kind = Math.floor((code & 255) / SHOP_VARIANTS), last = rows[i - 1];
    assert.ok(kind >= 1 && kind <= SHOP_KINDS.length && (code >> 8 & 127) <= SHOP_SIGNS.length);
    // The pieces of one shop, along a wall with bends, follow each other. Two alike side by side would be wider than any shop.
    run = last?.[0] === code ? run + Math.hypot(x1 - x0, z1 - z0) : Math.hypot(x1 - x0, z1 - z0);
    assert.ok(run <= 70, `front ${i} is ${run / 10} units wide`);
    if (last && last[0] !== code) changes++;
  });
  assert.ok(changes > 2400);
  assert.equal(new Set(rows.map(([code]) => Math.floor((code & 255) / SHOP_VARIANTS))).size, SHOP_KINDS.length);
});

test("only the Detailed look knows shops", () => {
  assert.match(facadeDetailedFragmentShader, /shopWindow\(/);
  assert.match(facadeDetailedVertexShader, /wallCorner=position/);
  assert.doesNotMatch(facadeFragmentShader + facadeVertexShader, /shop(Map|Window|At)|wallCorner/);
  const asked: string[] = [], real = globalThis.fetch;
  globalThis.fetch = ((url: string) => { asked.push(url); return new Promise(() => undefined); }) as unknown as typeof fetch;
  try {
    const surface = new ShopSurface(), frame = { backdrop: { shopFronts: { city: "berlin", bounds: [0, 1, 0, 1] } } } as unknown as SceneFrame;
    surface.update(frame, "current");
    surface.update(frame, "pixel");
    surface.update({ backdrop: {} } as unknown as SceneFrame, "detailed");
    assert.deepEqual([asked.length, surface.pending(), surface.uniforms.shopOn.value], [0, false, 0]);
    surface.update(frame, "detailed");
    surface.update(frame, "detailed");
    assert.equal(asked.length, 1);
    assert.match(asked[0]!, /cities\/berlin\/shops\.json$/);
    // The lamps of the night ask for the same file: one request for both.
    assert.ok(shopFrontsOf("berlin"));
    assert.equal(asked.length, 1);
  } finally { globalThis.fetch = real; }
});

test("a shop window keeps the hours of its kind after dusk, with no two of a kind apart", () => {
  const at = (kind: Parameters<typeof shopCode>[0], minute: number): number[] => [...new Set(Array.from({ length: SHOP_VARIANTS }, (_, i) => shopNight(shopCode(kind, i), minute)))];
  assert.deepEqual(at("clothes", 20 * 60), [1]);
  assert.deepEqual(at("restaurant", 22 * 60 + 10), [1]);
  assert.deepEqual(at("bar", 60), [1]);
  assert.deepEqual(at("vacant", 20 * 60), [0]);
  // Shut, its display stays softly lit, and burns lower in the small hours.
  const [late] = at("clothes", 22 * 60 + 10), [small] = at("clothes", 3 * 60);
  assert.ok(late! > .1 && late! < .9 && small! < late!);
  // Most shops of the city still show light at ten in the evening.
  const lit = rows.filter(([code]) => shopNight(code & 255, 22 * 60) > .1);
  assert.ok(lit.length > rows.length * .9);
});

test("the shader reads the clock by night alone: the program of the day knows no hours, no boards and no new shop light", () => {
  const surface = new ShopSurface();
  surface.update({ backdrop: {}, lighting: { glow: 1, minute: 1330 } } as unknown as SceneFrame, "detailed");
  assert.equal(surface.uniforms.shopClock.value, 1330);
  // The night's own text goes; what follows its #else stays.
  const day = facadeDetailedFragmentShader.replace(/#ifdef NIGHT_LAMPS\n((?:(?!#(?:else|endif|if))[^])*)(?:#else\n?((?:(?!#(?:endif|if))[^])*))?#endif/g, (_, _night: string, other = "") => other);
  for (const own of ["shopClock", "SHOP_HOURS", "signNight", "1.7:", "smoothstep(.1,.9,open)"]) {
    assert.ok(facadeDetailedFragmentShader.includes(own), own);
    assert.ok(!day.includes(own), own);
  }
  assert.match(day, /draw<\.68\?\.42/);
});

test("the pages hold every cell of Berlin's shops in an eighth of the memory", () => {
  const cells = shopCells(fronts, [-700, 700, -520, 520]), { data, width, height } = shopPages(cells), across = Math.ceil(cells.width / SHOP_PAGE);
  const first = Math.ceil(across * Math.ceil(cells.depth / SHOP_PAGE) / width);
  // As the shader looks it up (shop-front-chunks.ts).
  const read = (x: number, z: number): number[] => {
    const own = (Math.floor(z / SHOP_PAGE) * across + Math.floor(x / SHOP_PAGE)) * 4, page = data[own]! + data[own + 1]! * 256 - 1;
    if (page < 0) return [0, 0, 0, 0];
    const at = ((first + Math.floor(page / across) * SHOP_PAGE + z % SHOP_PAGE) * width + page % across * SHOP_PAGE + x % SHOP_PAGE) * 4;
    return [...data.subarray(at, at + 4)];
  };
  let shops = 0, wrong = 0;
  for (let z = 0; z < cells.depth; z++) for (let x = 0; x < cells.width; x++) {
    const at = (z * cells.width + x) * 4, was = cells.data.subarray(at, at + 4);
    if (was[0]) shops++;
    if (read(x, z).some((v, i) => v !== was[i])) wrong++;
  }
  assert.ok(shops > 10_000);
  assert.equal(wrong, 0);
  assert.equal(data.length, width * height * 4);
  assert.ok(data.length < cells.data.length / 8);
});
