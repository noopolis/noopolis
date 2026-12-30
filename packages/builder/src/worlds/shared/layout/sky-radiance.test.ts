import assert from "node:assert/strict";
import { test } from "vitest";
import { airLevels } from "./sky-air.ts";
import { skyLight } from "./sky-light.ts";
import { skyRadiance, skySun, skyTable, skyTones, type SkySetup } from "./sky-radiance.ts";

const BERLIN = { visibilityKm: 20, angstrom: 1.4, albedo: 0.89, mixingM: 1100, glow: "#d6955c", glowLevel: 0.6 };
const AMSTERDAM = { visibilityKm: 25, angstrom: 0.9, albedo: 0.95, mixingM: 900, glow: "#d2ae8c", glowLevel: 0.55 };
const BUENOS_AIRES = { visibilityKm: 14, angstrom: 1.1, albedo: 0.88, mixingM: 1000, glow: "#e3904c", glowLevel: 0.7 };
const setup = (elevation: number, city = BERLIN, weather = {}): SkySetup =>
  ({ sun: skySun(elevation, 180), moon: 0, air: airLevels(weather, city) });
const luma = (c: readonly number[]): number => 0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0);
const chroma = (c: readonly number[]): number => Math.max(...c) - Math.min(...c);

test("the sky's colour is a pure function of the sun, the city's air and the weather", () => {
  const a = skyTable(setup(30)), b = skyTable(setup(-4, AMSTERDAM, { cloud: 1, deck: 1, ceiling: 300 }));
  assert.deepEqual(skyTable(setup(30)), a, "the same inputs give the same table");
  assert.notDeepEqual(a, b, "other inputs give another");
  assert.deepEqual(skyTable(setup(30)), a, "and nothing computed in between changes it");
  const one = skyLight(30, 180, 0, { cloud: 0.2 }, BERLIN), two = skyLight(30, 180, 0, { cloud: 0.2 }, BERLIN);
  assert.equal(one, two, "the palette reuses a sky it already made");
  assert.notDeepEqual(skyLight(30, 180, 0, { cloud: 0.2 }, AMSTERDAM).tones, one.tones, "a city's air is part of it");
});

test("clear noon is blue overhead and paler toward the horizon", () => {
  const tones = skyTones(setup(50));
  assert.ok(tones.zenith[2] > tones.zenith[0] + 0.25, "blue overhead: " + tones.zenith.join());
  assert.ok(luma(tones.horizon) > luma(tones.zenith) && chroma(tones.horizon) < chroma(tones.zenith), "paler at the horizon: " + tones.horizon.join());
  assert.equal(tones.deck, null, "no deck in clear air");
});

test("sunrise and sunset are warm toward the sun, and night is dark", () => {
  const low = setup(2), towardSun = skyRadiance([0, 0.03, 1], low), away = skyRadiance([0, 0.6, -0.8], low);
  assert.ok(towardSun[0] > towardSun[2] + 0.2, "warm toward the sun: " + towardSun.join());
  assert.ok(away[2] > away[0], "still blue up away from it: " + away.join());
  const night = skyTones(setup(-8.5));
  assert.ok(luma(night.zenith) < 0.12, "dark overhead at night: " + night.zenith.join());
  const glowing = skyTones(setup(-8.5, BERLIN, { cloud: 1, deck: 1, ceiling: 400, humidity: 0.9 }));
  assert.ok(luma(glowing.horizon) > luma(night.horizon) && glowing.horizon[0] > glowing.horizon[2],
    "the city's light glows warm on a low deck at night: " + glowing.horizon.join());
});

test("each city's own air gives its own sky", () => {
  const skies = [BERLIN, AMSTERDAM, BUENOS_AIRES].map((city) => skyTones(setup(40, city)));
  for (let i = 0; i < skies.length; i++) for (let j = i + 1; j < skies.length; j++)
    assert.notDeepEqual(skies[i]?.horizon, skies[j]?.horizon, "cities " + i + " and " + j + " differ");
  const [berlin, amsterdam, buenosAires] = skies;
  assert.ok(chroma(amsterdam?.zenith ?? []) > chroma(buenosAires?.zenith ?? []), "Amsterdam's cleaner air is bluer than Buenos Aires' haze");
  assert.ok(berlin, "Berlin has a sky");
});

test("weather greys the sky: haze pales it and a low deck closes it", () => {
  const clear = skyTones(setup(40)), hazy = skyTones(setup(40, BERLIN, { haze: 1, humidity: 0.8 }));
  const low = skyTones(setup(40, BERLIN, { cloud: 1, deck: 1, ceiling: 160, humidity: 0.92 }));
  assert.ok(chroma(hazy.zenith) < chroma(clear.zenith), "haze pales the blue");
  assert.ok(low.deck && chroma(low.deck) < 0.03, "a low deck is grey: " + low.deck?.join());
  assert.ok(chroma(low.zenith) < 0.03, "and fills the sky");
});

test("over a lamp-lit street the night sky falls to two thirds and greys, stays above black without a moon, and without it no byte changes", () => {
  const night = { cloud: 0 }, plain = skyLight(-8.5, 200, 0, night, BERLIN), lit = skyLight(-8.5, 200, 0, night, BERLIN, 1);
  assert.notEqual(plain.key, lit.key);
  const linear = (c: readonly number[]): number => 0.2126 * c[0]! ** 2.2 + 0.7152 * c[1]! ** 2.2 + 0.0722 * c[2]! ** 2.2;
  const blue = (c: readonly number[]): number => (c[2]! - c[0]!) / (c[0]! + c[1]! + c[2]!);
  const share = linear(lit.tones.zenith) / linear(plain.tones.zenith);
  assert.ok(share > 0.55 && share < 0.75, `the zenith keeps ${share.toFixed(2)} of its light`);
  assert.ok(blue(lit.tones.zenith) > 0 && blue(lit.tones.zenith) < blue(plain.tones.zenith) * 0.7);
  // The picture curve presses anything under this to black; a moon adds less over the lamps than over a dark place.
  assert.ok(linear(lit.tones.zenith) > 0.004, `the moonless zenith holds ${linear(lit.tones.zenith).toFixed(4)}`);
  const moonlit = (lamps: number): number => linear(skyLight(-30, 200, 0.25, night, BERLIN, lamps).tones.zenith) / linear(skyLight(-30, 200, 0, night, BERLIN, lamps).tones.zenith);
  assert.ok(moonlit(1) < 1 + (moonlit(0) - 1) * 0.6);
  assert.deepEqual(skyTable(plain.setup), skyTable({ sun: plain.setup.sun, moon: 0, air: plain.setup.air }));
  assert.equal("lamps" in plain.setup, false);
});
