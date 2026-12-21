import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person } from "@noopolis/model";
import { citySolids } from "./city-solids.ts";
import { groceryAislesRoom, groceryRoom } from "./grocery-interiors.ts";

const cashier: Person = {
  id: "nico", name: "Nico Costa", role: "Cashier", story: "", goal: "", instructions: "", tools: [], teamIds: ["dia-market"],
};

test("groceryRoom draws red-and-white checkout, conveyor, acrylic guard, fresh displays, cashier and queue", () => {
  const m = citySolids();
  const res = groceryRoom({ m, x: 0, w: 7.2, back: -3.1, front: 2.1, door: 0, owner: "dia-market" }, [cashier]);
  assert.equal(res.seats.length, 1);
  assert.equal(res.seats[0]?.station, "grocery");
  assert.ok(res.guests.length >= 4, "expected checkout queue and display guest spots");

  assert.ok(m.faces.some(({ paint: { rgb: [r, g, b] } }) => r > 0.55 && g < 0.25 && b < 0.25), "red checkout fascia");
  assert.ok(m.faces.some(({ paint: { rgb: [r, g, b] } }) => r < 0.25 && g < 0.26 && b < 0.28), "dark conveyor belt");
  assert.ok(m.faces.some(({ paint: { rgb: [r, g, b] } }) => b > r + 0.05 && g > 0.55), "COVID protective acrylic shield");
  assert.ok(m.faces.some(({ paint: { rgb: [r, g, b] } }) => r > 0.5 && g > 0.35 && b < 0.35), "fresh produce display bin");
  assert.ok(m.fixtures?.some((f) => f.name === "till"), "cash register till fixture placed");
});

test("groceryAislesRoom draws backlit cold cases, varied stocked gondolas and browsing spots", () => {
  const m = citySolids();
  const res = groceryAislesRoom({ m, x: 0, w: 9.1, back: -3.2, front: 2.1, door: 0, owner: "dia-market" }, []);
  assert.ok(res.guests.length >= 6, "expected shopper browsing spots across aisles and cold cases");

  assert.ok(m.faces.some((f) => f.paint.emissive), "backlit cold-case interior");
  assert.ok(m.faces.some(({ paint: { rgb: [r, g, b] } }) => r > 0.65 && g > 0.5 && b < 0.3), "yellow supermarket price-rail strips");
  const distinctCss = new Set(m.faces.map((f) => f.paint.css));
  assert.ok(distinctCss.size >= 14, `expected varied grocery product palette, got ${distinctCss.size} distinct colours`);
});
