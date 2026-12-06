import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { cityLighting } from "./city-lighting.ts";
import { cityUtcOffsetMinutes, dayOfYear, type SunContext } from "./sun-position.ts";

const APRIL_15 = dayOfYear(2026, 4, 15);
const TOKYO: SunContext = { lat: 35.68124, lon: 139.76712, dayOfYear: APRIL_15, utcOffsetMinutes: cityUtcOffsetMinutes("tokyo", 139.76712) };
const AMSTERDAM: SunContext = { lat: 52.3731, lon: 4.8929, dayOfYear: APRIL_15, utcOffsetMinutes: cityUtcOffsetMinutes("amsterdam", 4.8929) };
const CLEAR = { cloud: 0.05, sun: 0.95, rain: 0 };
const OVERCAST = { cloud: 0.95, sun: 0.05, rain: 0.65 };

describe("cityLighting solar model", () => {
  test("produces warm golden-hour sunlight with cool shadow tint at dawn and before sunset", () => {
    // Amsterdam sunrise ~05:48 CET -> 06:20 is ~6 deg elevation (golden hour).
    const dawn = cityLighting({ minute: 380, light: 0.7 }, CLEAR, AMSTERDAM);
    assert.ok(dawn.sun, "dawn carries solar light");
    assert.ok(dawn.sun.elevation > 2 && dawn.sun.elevation < 12, "low dawn elevation");
    assert.ok(dawn.sun.golden > 0.6, "high golden factor at dawn");
    assert.ok(dawn.sun.color[0] > dawn.sun.color[2] * 1.8, "warm golden direct sun");
    assert.ok(dawn.sun.ambient[2] > dawn.sun.ambient[0] * 1.3, "cool blue shadow tint");
    assert.ok(dawn.sun.shadowStrength > 0.7, "strong shadows under clear dawn sky");

    // Tokyo sunset ~18:09 JST -> 17:35 is ~6 deg elevation (pre-sunset golden hour).
    const sunset = cityLighting({ minute: 1055, light: 0.7 }, CLEAR, TOKYO);
    assert.ok(sunset.sun && sunset.sun.golden > 0.6, "high golden factor before sunset");
    assert.ok(sunset.sun.direction[0] < -0.7, "evening sun shines from west (-X)");
  });

  test("softens or removes shadows and warms less under overcast or rainy weather", () => {
    const clearDawn = cityLighting({ minute: 380, light: 0.7 }, CLEAR, AMSTERDAM);
    const rainyDawn = cityLighting({ minute: 380, light: 0.7 }, OVERCAST, AMSTERDAM);
    assert.ok(clearDawn.sun && rainyDawn.sun);
    assert.ok(rainyDawn.sun.shadowStrength < 0.05, "heavy overcast rain removes cast shadows");
    assert.ok(rainyDawn.sun.golden < clearDawn.sun.golden * 0.4, "overcast warms far less");
    assert.ok(rainyDawn.sun.color[0] < clearDawn.sun.color[0] * 0.1, "direct sun beam suppressed by rain");
  });

  test("produces cool blue hour at civil twilight and preserves legacy night look after dark", () => {
    // Tokyo sunset ~18:09 JST -> 18:25 is ~-3 deg elevation (blue hour).
    const blue = cityLighting({ minute: 1105, light: 0.2 }, CLEAR, TOKYO);
    assert.ok(blue.sun);
    assert.ok(blue.sun.blueHour > 0.6, "blue hour peaks during civil twilight");
    assert.ok(blue.sun.ambient[2] > blue.sun.ambient[0] * 1.8, "blue hour ambient is cool cobalt");
    assert.ok(blue.glow > 0.3 && blue.glow < 0.95, "lamps and windows glow softly in blue hour");

    // Midnight: exact legacy night ambient and full lamp glow, zero shadow pass.
    const night = cityLighting({ minute: 0, light: 0 }, CLEAR, AMSTERDAM);
    assert.ok(night.sun);
    assert.equal(night.glow, 1);
    assert.equal(night.sun.shadowStrength, 0);
    assert.deepEqual(night.sun.color, [0, 0, 0]);
    assert.deepEqual(night.sun.ambient, [0.36, 0.45, 0.66]);
  });
});
