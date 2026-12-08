import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { dayOfYear } from "./sun-position.ts";
import { lunarPosition, lunarPositionAtDate } from "./moon-position.ts";

const near = (actual: number, expected: number, tol: number, label: string): void => {
  assert.ok(Math.abs(actual - expected) <= tol, `${label}: got ${actual.toFixed(3)}, want ${expected} ±${tol}`);
};

const AMSTERDAM = { lat: 52.3731, lon: 4.8929 };
const TOKYO = { lat: 35.68124, lon: 139.76712 };
const CAPE = { lat: -33.9249, lon: 18.4241 };

// Reference altitudes and azimuths from timeanddate.com moon tables and USNO-style almanacs, January to March 2026.
describe("lunarPosition", () => {
  test("matches published altitude, azimuth and phase for three cities and dates", () => {
    const amsFull = lunarPositionAtDate(AMSTERDAM.lat, AMSTERDAM.lon, new Date("2026-01-29T21:00:00Z"));
    near(amsFull.elevation, 65.9, 2.0, "Amsterdam waxing gibbous elevation");
    near(amsFull.azimuth, 180.2, 2.0, "Amsterdam waxing gibbous azimuth near south");
    near(amsFull.illuminated, 0.88, 0.05, "Amsterdam near-full illumination");

    const tokyoEvening = lunarPositionAtDate(TOKYO.lat, TOKYO.lon, new Date("2026-01-29T12:00:00Z"));
    near(tokyoEvening.elevation, 81.1, 2.0, "Tokyo near-full moon elevation");
    near(tokyoEvening.azimuth, 215.2, 2.0, "Tokyo near-full moon azimuth");
    near(tokyoEvening.illuminated, 0.85, 0.05, "Tokyo near-full illumination");

    const amsNew = lunarPositionAtDate(AMSTERDAM.lat, AMSTERDAM.lon, new Date("2026-01-18T20:00:00Z"));
    near(amsNew.elevation, -37.6, 2.5, "Amsterdam new moon below horizon");
    near(amsNew.illuminated, 0.001, 0.005, "Amsterdam new moon dark");

    const capeFull = lunarPositionAtDate(CAPE.lat, CAPE.lon, new Date("2026-01-29T21:00:00Z"));
    near(capeFull.elevation, 26.5, 2.0, "Cape Town evening moon elevation");
    near(capeFull.azimuth, 346.6, 2.0, "Cape Town evening moon azimuth");
    near(capeFull.illuminated, 0.88, 0.05, "Cape Town near-full illumination");
  });

  test("tracks local clock and time zone like the sun model", () => {
    const doy = dayOfYear(2026, 1, 29);
    const zoned = lunarPosition({
      ...AMSTERDAM, dayOfYear: doy, minute: 22 * 60, timeZone: "Europe/Amsterdam",
    });
    const utc = lunarPositionAtDate(AMSTERDAM.lat, AMSTERDAM.lon, new Date("2026-01-29T21:00:00Z"));
    near(zoned.azimuth, utc.azimuth, 1.5, "zoned vs UTC azimuth");
    near(zoned.elevation, utc.elevation, 1.5, "zoned vs UTC elevation");
  });
});