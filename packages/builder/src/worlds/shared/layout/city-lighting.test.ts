import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { daylightLight } from "@noopolis/model";
import type { CityAir } from "@noopolis/model";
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

describe("Detailed daylight shade white balance", () => {
  const luma = (c: readonly number[]): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

  test("keeps neutral grey neutral in clear day shade and overcast without shifting sunlit total, night or blue hour", () => {
    for (const mode of ["interactive", true] as const) {
      const stdNoon = cityLighting({ minute: 13 * 60, light: 1 }, CLEAR, AMSTERDAM, mode, false).sun!;
      const detNoon = cityLighting({ minute: 13 * 60, light: 1 }, CLEAR, AMSTERDAM, mode, true).sun!;
      // Shade stays neutral grey (blue minus red within 0.035 instead of +0.16..+0.24) and brighter than old dark blue.
      assert.ok(detNoon.ambient[2]! - detNoon.ambient[0]! <= 0.035, `mode=${String(mode)}: shade B-R too blue`);
      assert.ok(detNoon.ambient[2]! - detNoon.ambient[0]! >= -0.02, `mode=${String(mode)}: shade B-R too warm`);
      assert.ok(luma(detNoon.ambient) > 0.58, `mode=${String(mode)}: shade too dark`);
      assert.ok((detNoon.detailedShade ?? 0) > 0.99, "full daylight enables detailedShade");

      // Sunlit surfaces (ndl ~ 0.75) stay within 3/255 (~1.5%) of standard total luminance.
      const totalAt = (s: typeof stdNoon, ndl: number) => (luma(s.ambient) + luma(s.color) * ndl) * s.exposure;
      const sunDelta = Math.abs(totalAt(detNoon, 0.75) - totalAt(stdNoon, 0.75));
      assert.ok(sunDelta < 0.025, `mode=${String(mode)}: sunlit total shifted by ${sunDelta.toFixed(4)}`);

      // Overcast stays neutral grey.
      const detOvercast = cityLighting({ minute: 13 * 60, light: 1 }, { cloud: 0.95, sun: 0.05, rain: 0 }, AMSTERDAM, mode, true).sun!;
      assert.ok(Math.abs(detOvercast.ambient[2]! - detOvercast.ambient[0]!) <= 0.015, "overcast stays neutral");

      // Golden hour keeps warm sun and readable cool (never black) shade.
      const detDawn = cityLighting({ minute: 440, light: 0.7 }, CLEAR, AMSTERDAM, mode, true).sun!;
      assert.ok(detDawn.color[0]! > detDawn.color[2]! * 1.6, "golden hour keeps warm sun");
      assert.ok(detDawn.ambient[2]! > detDawn.ambient[0]! && luma(detDawn.ambient) > 0.42, "golden shade cool and readable");

      // Night and the blue hour of the morning do not move at all. The dusk of the evening ends in the same night.
      for (const slot of [{ minute: 0, light: 0 }, { minute: 335, light: 0.2 }, { minute: 1140, light: 0 }] as const) {
        const stdDark = cityLighting(slot, CLEAR, TOKYO, mode, false).sun!;
        const detDark = cityLighting(slot, CLEAR, TOKYO, mode, true).sun!;
        assert.deepEqual(detDark.ambient, stdDark.ambient, `dark ambient unchanged at minute ${slot.minute}`);
        assert.deepEqual(detDark.color, stdDark.color, `dark sun unchanged at minute ${slot.minute}`);
        assert.equal(detDark.detailedShade ?? 0, 0, `detailedShade off at minute ${slot.minute}`);
      }
    }
  });

  test("shades a neutral grey wall-and-ground scene near real-photo 0.66 ratio and |B-R| <= 8 in Detailed daylight", () => {
    const base = [0.65, 0.65, 0.65] as const;
    const noon = cityLighting({ minute: 13 * 60, light: 1 }, CLEAR, AMSTERDAM, "interactive", true).sun!;
    const srgb = (v: number) => Math.max(0, Math.min(1, v < 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)) * 255;
    const shadePixel = (ndl: number, vis: number, ny: number) => {
      const hemi = ny * 0.5 + 0.5;
      const wall = 1 - Math.abs(ny);
      const bounceLo = [0.96, 0.93, 0.89], zenithHi = [1.02, 1.02, 1.05];
      const wb = [1 + 0.02 * wall * (1 - vis), 1, 1 - 0.03 * wall * (1 - vis)];
      const raw = [0, 1, 2].map((c) => {
        const h = bounceLo[c]! + (zenithHi[c]! - bounceLo[c]!) * hemi;
        const light = noon.ambient[c]! * h * wb[c]! + noon.color[c]! * ndl * vis;
        const v = base[c]! * light * noon.exposure;
        return v > 0.92 ? 0.92 + (v - 0.92) / (1 + (v - 0.92) * 1.4) : v;
      });
      return raw.map((v) => srgb((v ** 2.2) * (0.96 / 0.6) / ((v ** 2.2) * (0.96 / 0.6) + 0.85)));
    };
    const sunGround = shadePixel(0.75, 1, 1);
    const shdGround = shadePixel(0, 0, 1);
    const shdWall = shadePixel(0, 0, 0);
    const ratio = luma(shdGround) / luma(sunGround);
    assert.ok(ratio >= 0.58 && ratio <= 0.75, `ground shade/sun ratio ${ratio.toFixed(2)} out of [0.58, 0.75]`);
    assert.ok(Math.abs(shdGround[2]! - shdGround[0]!) <= 8, `ground shade B-R=${(shdGround[2]! - shdGround[0]!).toFixed(1)} exceeds 8`);
    assert.ok(Math.abs(shdWall[2]! - shdWall[0]!) <= 8, `wall shade B-R=${(shdWall[2]! - shdWall[0]!).toFixed(1)} exceeds 8`);
  });

  test("lights the night of a lamp-lit city by its own grey glow in the Detailed look, and leaves the moon's blue to the others", () => {
    const city = { ...AMSTERDAM, air: { visibilityKm: 25, glowLevel: 0.55 } }, old = { ...AMSTERDAM, air: { visibilityKm: 40, glowLevel: 0.06 } };
    const light = (at: SunContext, minute: number, share: number, detailed: boolean) => cityLighting({ minute, light: share }, CLEAR, at, "interactive", detailed);
    const night = light(city, 1330, 0, true);
    // Near grey: blue may not lead red, which it did by more than half.
    assert.ok(night.sun!.ambient[2] <= night.sun!.ambient[0] && night.sun!.ambient[2] > night.sun!.ambient[0] * 0.85);
    // The other looks and a city without that glow keep every number, by night and moon too.
    for (const minute of [0, 180, 1330]) {
      assert.deepEqual(light(city, minute, 0, false).sun!.ambient, light(AMSTERDAM, minute, 0, false).sun!.ambient);
      assert.deepEqual(light(old, minute, 0, true).sun!.ambient, light(AMSTERDAM, minute, 0, true).sun!.ambient);
      assert.deepEqual(light(old, minute, 0, true).moon, light(AMSTERDAM, minute, 0, true).moon);
    }
    // The day keeps every number.
    for (const minute of [480, 720, 960]) assert.deepEqual(light(city, minute, 1, true).sun!.ambient, light(AMSTERDAM, minute, 1, true).sun!.ambient);
  });

  // What each city was like before its lamps lit it: the largest step in five minutes of dusk or dawn, of the brightness
  // and of the colour of its street light, then of its sky overhead.
  test.each([
    ["berlin", 0.0355, 0.1173, 0.1437, 0.2157], ["amsterdam", 0.0422, 0.1286, 0.1666, 0.2302], ["paris", 0.0452, 0.1412, 0.1401, 0.1922],
    ["new-york", 0.0388, 0.1358, 0.1469, 0.2069], ["tokyo", 0.0284, 0.0997, 0.1357, 0.1549], ["florence", 0.0419, 0.1416, 0.1698, 0.2340],
    ["buenos-aires", 0.0159, 0.0996, 0.1402, 0.1580], ["evian", 0.0446, 0.1321, 0.1763, 0.2311], ["doral", 0.0487, 0.1505, 0.1770, 0.2227],
  ] as const)("dusk and dawn over the lamps of %s take no larger step than they did without them", (id, ...before) => {
    const file = path.resolve(import.meta.dirname, `../../../../../registry/cities/${id}/city.json`);
    const { map, timeZone, air } = JSON.parse(readFileSync(file, "utf8")) as { map: { origin: [number, number] }; timeZone: string; air: CityAir };
    const at: SunContext = { lat: map.origin[0], lon: map.origin[1], dayOfYear: APRIL_15 + 1, timeZone, air };
    const luma = (c: readonly number[]): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!, most = [0, 0, 0, 0];
    const colours = (minute: number): (readonly number[])[] => {
      const light = cityLighting({ minute, light: daylightLight(minute) }, CLEAR, at, "interactive", true);
      return [light.sun!.ambient, light.sky!.tones.zenith];
    };
    for (const from of [290, 1010]) for (let minute = from; minute < from + 140; minute += 5) {
      const now = colours(minute), next = colours(minute + 5);
      now.forEach((a, k) => {
        const b = next[k]!, brighter = luma(b) - luma(a);
        most[k * 2] = Math.max(most[k * 2]!, Math.abs(brighter));
        most[k * 2 + 1] = Math.max(most[k * 2 + 1]!, Math.hypot(...a.map((v, i) => b[i]! - v - brighter)));
      });
    }
    most.forEach((step, k) => expect(step).toBeLessThanOrEqual(Number(before[k]) + 0.0001));
  });
});

describe("evening shade in the Detailed look", () => {
  const luma = (c: readonly number[]): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  const at = (minute: number, place: SunContext, detailed: boolean) =>
    cityLighting({ minute, light: daylightLight(minute) }, CLEAR, place, "interactive", detailed).sun!;

  test("is near grey at six in the evening, as bright as before, and leaves the sun's side the sky it had", () => {
    for (const place of [AMSTERDAM, TOKYO]) {
      const before = at(1080, place, false).ambient, sun = at(1080, place, true);
      assert.ok(before[2] > before[0] * 1.25, "the plain look keeps its blue shade");
      assert.ok(sun.evening! > 0.9, `evening has set in: ${sun.evening}`);
      assert.ok(sun.ambient[2] / sun.ambient[0] < 1.17 && sun.ambient[1] > sun.ambient[0] * 1.03, `lilac shade: ${sun.ambient.join(", ")}`);
      // Grey stone stays neutral to slightly blue: green never leads the mean of red and blue, and hardly trails it.
      const green = sun.ambient[1] / ((sun.ambient[0] + sun.ambient[2]) / 2);
      assert.ok(green < 1 && green > 0.95, `green against red and blue: ${green.toFixed(3)}`);
      const old = sun.ambient.map((v, i) => v * sun.eveningSky![i]!);
      assert.ok(Math.abs(luma(old) - luma(sun.ambient)) < 1e-9, "no brighter, no darker");
      assert.ok(old[2]! > old[0]! * 1.2, "the sun's side gets the old sky back");
    }
  });

  test("never touches the day, the night, the morning or another look, and sets in without a jump", () => {
    for (const place of [AMSTERDAM, TOKYO]) {
      let last = 0;
      for (let minute = 0; minute < 1440; minute += 5) {
        const now = at(minute, place, true).evening ?? 0;
        if (minute <= 960 || minute >= 1140) assert.equal(now, 0, `evening shade at minute ${minute}`);
        assert.equal(at(minute, place, false).evening ?? 0, 0, `another look at minute ${minute}`);
        assert.ok(Math.abs(now - last) < 0.2, `jump of ${(now - last).toFixed(2)} at minute ${minute}`);
        last = now;
      }
    }
  });

  test("stays away under a closed sky, whose light is grey already", () => {
    const { sun } = cityLighting({ minute: 1080, light: daylightLight(1080) }, OVERCAST, AMSTERDAM, "interactive", true);
    assert.equal(sun!.evening ?? 0, 0);
  });
});
