import assert from "node:assert/strict";
import { it } from "vitest";
import { ACCIDENT_HOURS, ACCIDENT_KINDS, accidentsPerDay, accidentWishes, cityAccidentRates, type AccidentKind } from "./city-accidents.ts";
import { cityById, cityIds } from "./city-registry.ts";

const near = (got: number, want: number, what: string): void => { assert.ok(Math.abs(got / want - 1) < .2, `${what}: ${got.toFixed(3)} for ${want.toFixed(3)}`); };

it("every city where cars drive says how many accidents it has and who counted them", () => {
  for (const id of cityIds()) {
    const { traffic } = cityById(id).definition, rates = cityAccidentRates(id);
    assert.equal(!!rates, !!traffic, id);
    if (!rates) continue;
    const perKm2 = accidentsPerDay(rates, 1);
    assert.ok(perKm2 > .02 && perKm2 < 2, `${id} has ${perKm2.toFixed(3)} accidents a day on a square kilometre`);
  }
});

it("a hundred days follow the table: how many, at which hours, of which kinds", () => {
  const rates = cityAccidentRates("paris")!, perDay = accidentsPerDay(rates, 8), wishes = Array.from({ length: 100 }, (_, day) => accidentWishes(perDay, "table", day)).flat();
  near(wishes.length / 100, perDay, "accidents a day");
  const all = ACCIDENT_HOURS.reduce((a, b) => a + b);
  for (let part = 6; part < 24; part += 3) {
    near(wishes.filter(({ second }) => second >= part * 3600 && second < (part + 3) * 3600).length / wishes.length, ACCIDENT_HOURS.slice(part, part + 3).reduce((a, b) => a + b) / all, `from ${part} to ${part + 3} o'clock`);
  }
  for (const [kind, share] of Object.entries(ACCIDENT_KINDS) as [AccidentKind, number][]) near(wishes.filter((wish) => wish.kind === kind).length / wishes.length, share, kind);
});

it("the same seed and day give the same accidents, another day gives others", () => {
  assert.deepEqual(accidentWishes(5, "same", 3), accidentWishes(5, "same", 3));
  assert.notDeepEqual(accidentWishes(5, "same", 3), accidentWishes(5, "same", 4));
});
