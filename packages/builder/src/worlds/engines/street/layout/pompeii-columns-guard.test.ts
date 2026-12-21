// Guard (runs on the base too): the columns a Pompeian building shows are the orders the record gives it (Mau 1899).
// It watches the column calls through the order file's own exports, which the base has, so on the base it fails because
// Apollo's court is drawn Tuscan and its temple Ionic and the Eumachia portico Corinthian, not because a module is missing.
import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import { cityMap } from "./city-map-data.ts";
import { mapLandmark } from "./city-map-landmarks.ts";

const seen = vi.hoisted(() => ({ orders: new Set<string>(), rows: [] as { order: string; count: number }[] }));
vi.mock("./ancient-orders.ts", async (original) => {
  const mod = await original<typeof import("./ancient-orders.ts")>();
  return {
    ...mod,
    ancientColumn: (...a: Parameters<typeof mod.ancientColumn>) => { seen.orders.add(a[6]); return mod.ancientColumn(...a); },
    ancientColumnRow: (...a: Parameters<typeof mod.ancientColumnRow>) => {
      seen.orders.add(a[7]);
      seen.rows.push({ order: a[7], count: a[3] });
      return mod.ancientColumnRow(...a);
    },
  };
});

const map = cityMap("pompeii");
const drawnOrders = (name: string): string[] => {
  const b = map.buildings.find((lot) => !lot.hidden && lot.name === name), landmark = mapLandmark(map, b);
  assert.ok(b && landmark, name);
  seen.orders.clear();
  seen.rows.length = 0;
  landmark.draw(citySolids(), map, b);
  return [...seen.orders].sort();
};

// The spec, from the record: Jupiter's porch Corinthian and lower cella Ionic (Mau ch. VIII); the Basilica Ionic (IX); Apollo's court Ionic and
// its temple Corinthian (X); Eumachia's court Corinthian and its Forum portico Doric (XV).
const EXTERIOR: readonly [string, string[]][] = [
  ["Basilica of Pompeii", ["ionic"]], ["Temple of Apollo", ["corinthian", "ionic"]],
  ["Building of Eumachia", ["corinthian", "doric"].sort()],
];

for (const [name, orders] of EXTERIOR)
  test(name + " draws the orders the record gives it", () => assert.deepEqual(drawnOrders(name), orders, name));

test("Jupiter has a Corinthian porch with six front columns and two Ionic rows in the cella", () => {
  assert.deepEqual(drawnOrders("Temple of Jupiter"), ["corinthian", "ionic"]);
  const counts = (order: string) => seen.rows.filter((row) => row.order === order).map((row) => row.count).sort();
  assert.deepEqual(counts("corinthian"), [3, 3, 6]);
  assert.deepEqual(counts("ionic"), [4, 4]);
});
