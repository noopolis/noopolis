import assert from "node:assert/strict";
import { test } from "vitest";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { drawPortenoBuildingDetails, hasPortenoDressing } from "./city-backdrop-porteno.ts";
import { BackdropSink, FacadeSink } from "./city-backdrop-sink.ts";
import type { ExposedEdge } from "./city-backdrop-zakkyo.ts";

const CITY = "buenos-aires-almagro";
// A 10 by 8 lot whose front (its south edge, z = 8) faces the street.
const ring: [number, number][] = [[0, 0], [10, 0], [10, 8], [0, 8]];
const front: ExposedEdge = { index: 2, a: [10, 8], b: [0, 8], length: 10 };
const lot = (use: string, index = 7): MapBuilding => ({ index, use, rings: [ring] }) as unknown as MapBuilding;

function dress(use: string, top: number, avenue = false, city = CITY): { ys: number[]; zs: number[]; signs: number } {
  const sink = new BackdropSink(1 << 12), facades = new FacadeSink(1 << 12);
  drawPortenoBuildingDetails(sink, facades, city, { building: lot(use), floor: 0, top, seed: 11, area: 80 }, [front], avenue ? new Set([2]) : undefined);
  const flats = sink.result(), ys: number[] = [], zs: number[] = [];
  for (let i = 0; i < flats.length; i += 6) [ys[ys.length], zs[zs.length]] = [flats[i + 1]!, flats[i + 2]!];
  assert.ok([...flats].every(Number.isFinite));
  return { ys, zs, signs: facades.result().length };
}

test("only a city whose streetscape asks for it is dressed", () => {
  assert.equal(hasPortenoDressing(CITY), true);
  assert.equal(hasPortenoDressing("amsterdam"), false);
  assert.equal(dress("house", 12, true, "amsterdam").ys.length, 0);
});

test("a block of flats has a parapet, the tank on its machine room and a balcony on each upper storey of its front", () => {
  const { ys, zs } = dress("house", 12);
  const roof = ys.filter((y) => y > 12 + 1e-3);
  assert.ok(roof.length > 0 && Math.max(...roof) <= 12 + 1.82 + 1e-3, "the tank stands on the machine room, no higher");
  const out = zs.filter((z) => z > 8 + 1e-3);
  assert.ok(out.length > 0 && Math.max(...out) <= 8 + 0.4, "balconies stand out from the front by under a metre");
  // One slab a storey from the first floor up to the last below the roof: 1.65, then every 1.3.
  const slabs = new Set(zs.flatMap((z, i) => z > 8.3 && Math.abs(ys[i]! % 1.3 - (1.65 + .06) % 1.3) < 1e-3 ? [ys[i]!.toFixed(2)] : []));
  assert.equal(slabs.size, Math.floor((12 - 0.2 - 1.65) / 1.3));
});

test("a low house keeps a small tank on a stand and no balconies; a shop on the avenue gets its awning and sign", () => {
  const low = dress("house", 4);
  assert.ok(Math.max(...low.ys) < 4 + 1, "a low house's tank is small");
  assert.ok(low.zs.every((z) => z <= 8 + 1e-3), "no balconies on a low house");
  const shop = dress("shop", 4, true);
  assert.ok(shop.signs > 0, "the shop's sign is lit");
  assert.ok(shop.zs.some((z, i) => z > 8.5 && shop.ys[i]! < 1.4), "the awning reaches out over the pavement");
});
