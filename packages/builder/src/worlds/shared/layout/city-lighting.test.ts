import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { cityLighting } from "./city-lighting.ts";
import { dayOfYear, type SunContext } from "./sun-position.ts";
import { lunarPositionAtDate } from "./moon-position.ts";

const APRIL_15 = dayOfYear(2026, 4, 15);
const TOKYO: SunContext = { lat: 35.68124, lon: 139.76712, dayOfYear: APRIL_15, timeZone: "Asia/Tokyo" };
const AMSTERDAM: SunContext = { lat: 52.3731, lon: 4.8929, dayOfYear: APRIL_15, timeZone: "Europe/Amsterdam" };
const CLEAR = { cloud: 0.05, sun: 0.95, rain: 0 };
const OVERCAST = { cloud: 0.95, sun: 0.05, rain: 0.65 };

describe("cityLighting solar model", () => {
  test("produces warm golden-hour sunlight with cool shadow tint at dawn and before sunset", () => {
    // Amsterdam sunrise on April 15 is ~06:46 CEST -> 07:20 CEST (440 min) is ~5.5 deg elevation (golden hour).
    const dawn = cityLighting({ minute: 440, light: 0.7 }, CLEAR, AMSTERDAM);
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
    const clearDawn = cityLighting({ minute: 440, light: 0.7 }, CLEAR, AMSTERDAM);
    const rainyDawn = cityLighting({ minute: 440, light: 0.7 }, OVERCAST, AMSTERDAM);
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

  test("follows the simulation's night and day wherever the real sun stands at that minute", () => {
    // 19:00 in April: the simulation's dusk is over while the Amsterdam sun is still 14 degrees up.
    const night = cityLighting({ minute: 1140, light: 0 }, CLEAR, AMSTERDAM);
    assert.ok(night.sun);
    assert.equal(night.glow, 1, "windows and lamps light at the simulation's night");
    assert.deepEqual(night.sun.color, [0, 0, 0]);
    assert.equal(night.sun.shadowStrength, 0);
    assert.deepEqual(night.sun.ambient, [0.36, 0.45, 0.66]);
    // 16:50 in late December: the simulation's day is still up after the Amsterdam sunset.
    const winter = cityLighting({ minute: 1010, light: 1 }, CLEAR, { ...AMSTERDAM, dayOfYear: dayOfYear(2026, 12, 21) });
    assert.ok(winter.sun);
    assert.equal(winter.glow, 0, "no night glow in the simulation's day");
    assert.ok(winter.sun.shadowStrength > 0.7 && winter.sun.direction[1] > 0.1, "the sun lights the city from above the horizon");
    assert.ok(winter.sun.direction[0] < -0.5, "from the real sun's bearing in the south-west");
  });

  test("adds cool moonlight when the moon is up and full after dusk", () => {
    const doy = dayOfYear(2026, 2, 1);
    const minute = 23 * 60 + 9;
    const moonUp = lunarPositionAtDate(AMSTERDAM.lat, AMSTERDAM.lon, new Date("2026-02-01T22:09:00Z"));
    assert.ok(moonUp.elevation > 20 && moonUp.illuminated > 0.97, "fixture moon is high and full");
    const lit = cityLighting({ minute, light: 0 }, CLEAR, { ...AMSTERDAM, dayOfYear: doy });
    assert.ok(lit.moon?.visible, "near-full night carries moon light");
    const sum = lit.moon!.color[0] + lit.moon!.color[1] + lit.moon!.color[2];
    assert.ok(sum > 0.05, "moon directional tint is non-zero");
    assert.ok(lit.moon!.color[2]! > lit.moon!.color[0]!, "moon light is cool blue");
    assert.ok(lit.gain[2]! > 0.5, "night gain picks up moon fill");

    // Full moonlight must stay dimmer than daytime shadow ambient so moonlit nights and unshadowed interiors clearly darken.
    const day = cityLighting({ minute: 13 * 60, light: 1 }, CLEAR, { ...AMSTERDAM, dayOfYear: doy });
    const luma = (c: readonly number[]): number => 0.299 * c[0]! + 0.587 * c[1]! + 0.114 * c[2]!;
    const dayShadowLuma = luma(day.sun!.ambient);
    const nightAmbientLuma = luma(lit.sun!.ambient);
    const nightPeakLuma = luma([
      lit.sun!.ambient[0] + lit.moon!.color[0],
      lit.sun!.ambient[1] + lit.moon!.color[1],
      lit.sun!.ambient[2] + lit.moon!.color[2],
    ]);
    assert.ok(nightAmbientLuma < dayShadowLuma, "moonlit night ambient stays below daytime shadow");
    assert.ok(nightPeakLuma < dayShadowLuma * 1.15, "peak unshadowed moonlight never approaches daytime sun");
  });

  test("omits moon light on a new moon night", () => {
    const doy = dayOfYear(2026, 1, 18);
    const lit = cityLighting({ minute: 20 * 60, light: 0 }, CLEAR, { ...AMSTERDAM, dayOfYear: doy });
    assert.equal(lit.moon, undefined);
  });
});

test("live daylight moves light from the sky to the sun without changing the total on level ground", () => {
  for (const minute of [450, 600, 780, 1020, 1140]) for (const city of [AMSTERDAM, TOKYO]) {
    const plain = cityLighting({ minute, light: 1 }, CLEAR, city, false).sun!, live = cityLighting({ minute, light: 1 }, CLEAR, city, "interactive").sun!;
    const level = Math.min(1, live.direction[1] * 1.4 + 0.2), luma = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    const total = (sun: typeof plain) => (luma(sun.ambient) + luma(sun.color) * level) * sun.exposure;
    assert.ok(Math.abs(total(live) / total(plain) - 1) < 0.002, `same light on level ground at ${minute}`);
    assert.ok(luma(live.ambient) < luma(plain.ambient) * (1 - 0.05 * level), "firmer shade");
    // Each part keeps its own colour, so a grey surface keeps its grey in the sun and in the shade.
    for (const part of ["color", "ambient"] as const) for (const i of [0, 2]) {
      assert.ok(Math.abs(live[part][i]! / live[part][1]! - plain[part][i]! / plain[part][1]!) < 1e-9);
    }
  }
});
