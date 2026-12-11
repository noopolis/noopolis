import assert from "node:assert/strict";
import { test } from "vitest";
import { airLevels, dewPoint, KOSCHMIEDER } from "./sky-air.ts";

const BERLIN = { visibilityKm: 20 };

test("the city's own visibility sets its clear air, and a stated visibility wins", () => {
  const clear = airLevels(null, BERLIN);
  assert.ok(Math.abs(clear.visibility - 20000) < 1, "20 km: " + clear.visibility);
  assert.ok(airLevels(null, { visibilityKm: 40 }).visibility > clear.visibility, "a cleaner city sees further");
  const stated = airLevels({ visibility: 800, rain: 0.5 }, BERLIN);
  assert.ok(Math.abs(stated.visibility - 800) < 1, "the observation's 800 m: " + stated.visibility);
  assert.ok(stated.water > 0, "rain keeps its droplets' share of it");
  assert.ok(Math.abs(KOSCHMIEDER / (stated.aerosol + stated.water + 13.558e-6) - 800) < 1, "extinction is 3.912 over the visibility");
});

test("humid air, haze, drizzle and rain each shorten the view", () => {
  const base = airLevels({ humidity: 0.7 }, BERLIN).visibility;
  for (const weather of [{ humidity: 0.95 }, { humidity: 0.7, haze: 1 }, { humidity: 0.7, drizzle: 0.3 }, { humidity: 0.7, rain: 1 }])
    assert.ok(airLevels(weather, BERLIN).visibility < base * 0.8, JSON.stringify(weather));
});

test("a low deck stands where the forecast puts its base, else at the humid air's condensation level, and fog on the ground", () => {
  const stated = airLevels({ cloud: 1, deck: 1, ceiling: 160 }, BERLIN);
  assert.equal(stated.ceiling, 160);
  assert.ok(stated.top > stated.ceiling + 200 && stated.cover > 0.97, "a closed layer some hundreds of metres thick");
  const lifted = airLevels({ cloud: 1, deck: 1, temperature: 8, humidity: 0.9 }, BERLIN);
  const spread = 8 - dewPoint(8, 0.9);
  assert.ok(Math.abs((lifted.ceiling ?? 0) - 125 * spread) < 1, "125 m per degree of dew-point spread: " + lifted.ceiling);
  assert.equal(airLevels({ cloud: 1, fog: 0.8 }, BERLIN).ceiling, 0, "fog is a deck on the ground");
  assert.equal(airLevels({ cloud: 1, deck: 1, ceiling: 2000 }, BERLIN).ceiling, null, "a high deck is no ceiling over the city");
  assert.equal(airLevels({ cloud: 0.4, deck: 0, temperature: 8, humidity: 0.9 }, BERLIN).ceiling, null, "broken cumulus is none");
});
