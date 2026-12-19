// Guard: the columns Pompeii draws are the orders its building-type table says, dressed in the period's look, and a
// column drawn outside a Pompeii scope is the old one (so Rome and Athens keep theirs). Orders and sources: pompeii-columns.ts.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import { ancientColumn, type AncientOrder } from "./ancient-orders.ts";
import { FLUTES, VITRUVIAN_RATIO, recordColumnOrders, taper, withColumnStyle } from "./ancient-column-style.ts";
import { cityMap } from "./city-map-data.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { buildingTypeOrders, columnRecords, forumColonnade } from "./pompeii-columns.ts";
import { houseColumnOrder } from "./pompeii-house-column.ts";

const map = cityMap("pompeii");
const drawnOrders = (name: string): Set<AncientOrder> => {
  const b = map.buildings.find((lot) => !lot.hidden && lot.name === name), landmark = mapLandmark(map, b);
  assert.ok(b && landmark, name);
  return new Set(recordColumnOrders(() => landmark.draw(citySolids(), map, b)).orders);
};
const tabled = (name: string): Set<AncientOrder> =>
  new Set(columnRecords.filter((r) => r.name === name && r.view !== "interior").map((r) => r.order));

test("the buildings whose orders Mau gives draw exactly those orders on their exterior", () => {
  for (const name of ["Temple of Jupiter", "Basilica of Pompeii", "Temple of Apollo", "Building of Eumachia"])
    assert.deepEqual([...drawnOrders(name)].sort(), [...tabled(name)].sort(), name);
});

test("a building the table covers never draws an order outside it", () => {
  for (const name of ["Stabian Baths", "Temple of Venus", "Temple of Fortuna Augusta"]) {
    const allowed = tabled(name);
    for (const order of drawnOrders(name)) assert.ok(allowed.has(order), name + " draws " + order);
  }
});

test("Apollo's court is Ionic and its temple Corinthian, the Eumachia portico Doric (Mau ch. X and XV)", () => {
  const apollo = drawnOrders("Temple of Apollo");
  assert.ok(apollo.has("ionic") && apollo.has("corinthian") && !apollo.has("tuscan"));
  assert.ok(drawnOrders("Building of Eumachia").has("doric"));
});

test("every record names its source and its doubt, and an attested one cites Mau by chapter", () => {
  for (const r of [...columnRecords, forumColonnade]) {
    assert.ok(r.source && r.uncertainty && r.object && r.material && r.repairs, r.name + " " + r.space);
    if (r.status === "attested") assert.match(r.source, /Mau 1899, ch\. [IVXL]+/, r.name);
  }
  for (const row of buildingTypeOrders) assert.ok(row.orders.length && row.basis, row.type);
});

test("the Faun houses its orders as Mau gives them: Tuscan atrium, Corinthian tetrastyle, Ionic then Doric peristyle", () => {
  assert.equal(houseColumnOrder("faun", "7", "atrium", true), "corinthian");
  assert.equal(houseColumnOrder("faun", "36", "peristyle", false), "ionic");
  assert.equal(houseColumnOrder("faun", "40", "peristyle", false), "doric");
  assert.equal(houseColumnOrder("poet", "10", "peristyle", false), "doric");
});

test("Vitruvian numbers: orders, flutes and the taper by height in Roman feet", () => {
  assert.deepEqual(VITRUVIAN_RATIO, { tuscan: 7, doric: 7, ionic: 9, corinthian: 10 });
  assert.deepEqual(FLUTES, { tuscan: 0, doric: 20, ionic: 24, corinthian: 24 });
  assert.equal(taper("doric", 4), 5 / 6);
  assert.equal(taper("ionic", 8), 6 / 7);
  assert.equal(taper("tuscan", 8), .75);
});

test("in a Pompeii scope a Doric column is fluted and its lower third painted; outside one it is the old column", () => {
  const draw = (): number => { const m = citySolids(); ancientColumn(m, 0, 0, 0, .1, 1.4, "doric", "#ccc", "#aaa"); return m.faces.length; };
  const plain = draw();
  const fluted = withColumnStyle(() => ({ lower: "#9e3824", plain: 1 / 3 }), draw);
  assert.ok(plain < 40, "the old column is a 10-sided lathe and an abacus");
  assert.ok(fluted > 2 * plain, "the period column has 20 flutes of two facets, a plain foot and a capital");
  assert.equal(draw(), plain, "the scope ends with the draw");
});
