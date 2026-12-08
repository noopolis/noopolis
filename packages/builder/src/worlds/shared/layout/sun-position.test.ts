import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { dayOfYear, solarPosition, solarPositionAtDate, timeZoneUtcOffsetMinutes } from "./sun-position.ts";

const TOKYO = { lat: 35.68124, lon: 139.76712 };
const AMSTERDAM = { lat: 52.3731, lon: 4.8929 };
const BERLIN = { lat: 52.5186, lon: 13.3982 };
const FLORENCE = { lat: 43.7696, lon: 11.2558 };

function near(actual: number, expected: number, tolerance: number, label: string): void {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected.toFixed(2)} +/- ${tolerance}, got ${actual.toFixed(2)}`);
}

describe("solarPosition", () => {
  test("matches known NOAA azimuth and elevation for Tokyo within 1 degree", () => {
    // 2026-06-21 12:00 JST (03:00 UTC) - summer solstice near solar noon
    const summerNoon = solarPositionAtDate(TOKYO.lat, TOKYO.lon, new Date("2026-06-21T03:00:00Z"));
    near(summerNoon.elevation, 77.2, 1.0, "Tokyo summer noon elevation");
    near(summerNoon.azimuth, 198.2, 1.0, "Tokyo summer noon azimuth");

    // 2026-06-21 06:00 JST (2026-06-20 21:00 UTC) - summer morning
    const summerMorning = solarPositionAtDate(TOKYO.lat, TOKYO.lon, new Date("2026-06-20T21:00:00Z"));
    near(summerMorning.elevation, 16.8, 1.0, "Tokyo summer morning elevation");
    near(summerMorning.azimuth, 72.8, 1.0, "Tokyo summer morning azimuth");

    // 2026-12-21 12:00 JST (03:00 UTC) - winter solstice near solar noon
    const winterNoon = solarPositionAtDate(TOKYO.lat, TOKYO.lon, new Date("2026-12-21T03:00:00Z"));
    near(winterNoon.elevation, 30.7, 1.0, "Tokyo winter noon elevation");
    near(winterNoon.azimuth, 185.7, 1.0, "Tokyo winter noon azimuth");

    // 2026-03-20 12:00 JST (03:00 UTC) - vernal equinox
    const equinoxNoon = solarPosition({
      ...TOKYO, dayOfYear: dayOfYear(2026, 3, 20), minute: 720, utcOffsetMinutes: 540, year: 2026,
    });
    near(equinoxNoon.elevation, 54.0, 1.0, "Tokyo equinox noon elevation");
    near(equinoxNoon.azimuth, 184.9, 1.0, "Tokyo equinox noon azimuth");
  });

  test("matches known NOAA azimuth and elevation for Amsterdam within 1 degree", () => {
    // 2026-06-21 12:00 UTC (14:00 CEST) - summer solstice near solar noon
    const summerNoon = solarPositionAtDate(AMSTERDAM.lat, AMSTERDAM.lon, new Date("2026-06-21T12:00:00Z"));
    near(summerNoon.elevation, 60.9, 1.0, "Amsterdam summer noon elevation");
    near(summerNoon.azimuth, 188.6, 1.0, "Amsterdam summer noon azimuth");

    // 2026-06-21 06:00 UTC (08:00 CEST) - summer morning
    const summerMorning = solarPositionAtDate(AMSTERDAM.lat, AMSTERDAM.lon, new Date("2026-06-21T06:00:00Z"));
    near(summerMorning.elevation, 21.0, 1.0, "Amsterdam summer morning elevation");
    near(summerMorning.azimuth, 78.6, 1.0, "Amsterdam summer morning azimuth");

    // 2026-12-21 12:00 UTC (13:00 CET) - winter solstice near solar noon
    const winterNoon = solarPositionAtDate(AMSTERDAM.lat, AMSTERDAM.lon, new Date("2026-12-21T12:00:00Z"));
    near(winterNoon.elevation, 14.1, 1.0, "Amsterdam winter noon elevation");
    near(winterNoon.azimuth, 184.6, 1.0, "Amsterdam winter noon azimuth");

    // 2026-03-20 12:00 UTC (13:00 CET) - vernal equinox via solarPosition
    const equinox = solarPosition({
      ...AMSTERDAM, dayOfYear: dayOfYear(2026, 3, 20), minute: 780, utcOffsetMinutes: 60, year: 2026,
    });
    near(equinox.elevation, 37.5, 1.0, "Amsterdam equinox 13:00 CET elevation");
    near(equinox.azimuth, 183.8, 1.0, "Amsterdam equinox 13:00 CET azimuth");
  });

  test("distinguishes Tokyo, Florence and Berlin at the same local time and day", () => {
    const doy = dayOfYear(2026, 4, 15);
    const tokyo = solarPosition({ ...TOKYO, dayOfYear: doy, minute: 720, timeZone: "Asia/Tokyo" });
    const florence = solarPosition({ ...FLORENCE, dayOfYear: doy, minute: 720, timeZone: "Europe/Rome" });
    const berlin = solarPosition({ ...BERLIN, dayOfYear: doy, minute: 720, timeZone: "Europe/Berlin" });
    // Lower latitude = higher midday sun: Tokyo (35.7N) > Florence (43.8N) > Berlin (52.5N).
    assert.ok(tokyo.elevation > florence.elevation + 6, "Tokyo noon sun is higher than Florence");
    assert.ok(florence.elevation > berlin.elevation + 6, "Florence noon sun is higher than Berlin");
  });

  test("resolves IANA time zones with daylight saving transitions", () => {
    const winter = dayOfYear(2026, 12, 21);
    const summer = dayOfYear(2026, 6, 21);
    const dstDay = dayOfYear(2026, 3, 29); // Europe springs forward at 01:00 UTC (02:00 -> 03:00)
    assert.equal(timeZoneUtcOffsetMinutes("Europe/Amsterdam", 2026, winter, 720), 60);
    assert.equal(timeZoneUtcOffsetMinutes("Europe/Amsterdam", 2026, summer, 720), 120);
    assert.equal(timeZoneUtcOffsetMinutes("Europe/Amsterdam", 2026, dstDay, 90), 60); // 01:30 CET
    assert.equal(timeZoneUtcOffsetMinutes("Europe/Amsterdam", 2026, dstDay, 210), 120); // 03:30 CEST
    assert.equal(timeZoneUtcOffsetMinutes("Asia/Tokyo", 2026, winter, 720), 540);
    assert.equal(timeZoneUtcOffsetMinutes("Asia/Tokyo", 2026, summer, 720), 540);

    // 2026-06-21 14:00 local CEST in Amsterdam equals 12:00 UTC.
    const zonedSummer = solarPosition({ ...AMSTERDAM, dayOfYear: summer, minute: 840, timeZone: "Europe/Amsterdam" });
    const utcSummer = solarPositionAtDate(AMSTERDAM.lat, AMSTERDAM.lon, new Date("2026-06-21T12:00:00Z"));
    near(zonedSummer.elevation, utcSummer.elevation, 1e-4, "DST summer elevation matches UTC");
    near(zonedSummer.azimuth, utcSummer.azimuth, 1e-4, "DST summer azimuth matches UTC");
  });

  test("looks a zone's offset up once per local minute however often a frame asks", () => {
    const dstDay = dayOfYear(2026, 3, 29);
    const formatToParts = Intl.DateTimeFormat.prototype.formatToParts;
    let lookups = 0;
    Intl.DateTimeFormat.prototype.formatToParts = function (this: Intl.DateTimeFormat, date) { lookups++; return formatToParts.call(this, date); };
    try {
      const frames = Array.from({ length: 60 }, (_, i) => timeZoneUtcOffsetMinutes("Europe/Paris", 2026, dstDay, 600 + i / 60));
      assert.deepEqual(new Set(frames), new Set([120]));
      assert.equal(lookups, 2, "one minute of frames costs one two-step lookup");
    } finally {
      Intl.DateTimeFormat.prototype.formatToParts = formatToParts;
    }
    // Either side of the spring-forward minute still resolves its own offset.
    assert.equal(timeZoneUtcOffsetMinutes("Europe/Paris", 2026, dstDay, 119.9), 60);
    assert.equal(timeZoneUtcOffsetMinutes("Europe/Paris", 2026, dstDay, 180.5), 120);
    assert.equal(timeZoneUtcOffsetMinutes("Europe/Paris", 2026, dstDay, 90.25), 60);
  });

  test("maps azimuth and elevation to Noopolis world axes (+X east, +Y up, +Z south)", () => {
    const doy = dayOfYear(2026, 3, 20);
    const morning = solarPosition({ ...BERLIN, dayOfYear: doy, minute: 420, utcOffsetMinutes: 60 });
    const noon = solarPosition({ ...BERLIN, dayOfYear: doy, minute: 720, utcOffsetMinutes: 60 });
    const evening = solarPosition({ ...BERLIN, dayOfYear: doy, minute: 1020, utcOffsetMinutes: 60 });
    assert.ok(morning.direction[0] > 0.7 && morning.direction[1] > 0, "morning sun is in +X east");
    assert.ok(noon.direction[2] > 0.5 && noon.direction[1] > 0.5, "midday sun is in +Z south");
    assert.ok(evening.direction[0] < -0.7 && evening.direction[1] > 0, "evening sun is in -X west");
    const len = Math.hypot(...noon.direction);
    near(len, 1, 1e-6, "unit direction vector");
  });
});
