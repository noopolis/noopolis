// Unit tests of the column table: the drawn orders agree with the table, every record has its source and doubt, the Vitruvian
// numbers hold, and a column outside a Pompeii scope is the old one. The guard that fails on the base is pompeii-columns-guard.test.ts.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import { ancientColumn, type AncientOrder } from "./ancient-orders.ts";
import { FLUTES, VITRUVIAN_RATIO, collectFineColumns, recordColumnOrders, taper, withColumnStyle, withPlainColumns } from "./ancient-column-style.ts";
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

test("every record names its source and its doubt, and an attested one cites Mau by chapter", () => {
  for (const r of [...columnRecords, forumColonnade]) {
    assert.ok(r.source && r.uncertainty && r.object && r.material && r.repairs, r.name + " " + r.space);
    if (r.status === "attested") assert.match(r.source, /Mau 1899, ch\. [IVXL]+/, r.name);
  }
  for (const row of buildingTypeOrders) assert.ok(row.orders.length && row.basis, row.type);
});

test("records name what Mau does not give or what AD 79 changed: Isis, Basilica and Fortuna are reconstructed, Apollo's recast capitals are recorded", () => {
  const find = (landmark: string, space?: string) => columnRecords.find((r) => r.landmark === landmark && (!space || r.space === space))!;
  const isis = find("pompeii/temple-of-isis"), basilica = find("pompeii/basilica"), fortuna = find("pompeii/fortuna"), court = find("pompeii/temple-of-apollo", "temenos court");
  assert.equal(isis.status, "reconstructed");
  assert.match(isis.uncertainty, /Corinthian capitals/);
  assert.equal(basilica.status, "reconstructed");
  assert.match(basilica.uncertainty, /big columns/);
  assert.equal(fortuna.status, "reconstructed");
  assert.match(fortuna.repairs, /AD 63/);
  assert.match(fortuna.repairs, /not been rebuilt/);
  assert.equal(court.status, "attested");
  assert.match(court.uncertainty, /Choice recorded/);
  assert.match(court.repairs, /earthquake/);
  assert.doesNotMatch(court.repairs, /AD 79/);
  assert.equal(court.look.capitalOrder, "corinthian");
  assert.ok(court.look.capital && court.look.stucco, "stucco coat and a painted recast capital, not marble");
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

test("a landmark's plain stand-in is light and lies inside the fine column, which goes to the collector", () => {
  const triangles = (m: ReturnType<typeof citySolids>): number => m.faces.reduce((n, f) => n + f.points.length - 2, 0);
  const reach = (m: ReturnType<typeof citySolids>): number => Math.max(...m.faces.flatMap((f) => f.points.map((p) => Math.hypot(p[0]! - 3, p[2]! - 4))));
  const draw = (m: ReturnType<typeof citySolids>): void =>
    withColumnStyle(() => ({ flutes: 24, base: true, lower: "#9e3824", plain: 1 / 3 }), () => ancientColumn(m, 3, 0, 4, .1, 1.6, "ionic", "#ccc", "#aaa"));
  const fine = citySolids(), plain = citySolids();
  draw(fine);
  withPlainColumns(() => draw(plain));
  assert.ok(triangles(plain) <= 110, "the stand-in costs about what the old column did: " + triangles(plain));
  assert.ok(triangles(fine) > 3 * triangles(plain), "the fine column has flutes, a base and a carved capital: " + triangles(fine));
  assert.ok(reach(plain) < reach(fine), "the stand-in is inside the fine column");
  const into = citySolids(), away = citySolids();
  const placed = collectFineColumns(into, () => withPlainColumns(() => draw(away)));
  assert.equal(away.faces.length, 0, "the collector takes the column from the model");
  assert.deepEqual(placed.map((c) => [c.x, c.z, c.to - c.from]), [[3, 4, fine.faces.length]]);
});
