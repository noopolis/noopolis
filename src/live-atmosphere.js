import { daylightPhase } from "./daylight-package.js";

const wrap = (value, period) => ((value % period) + period) % period;
const blend = (a, b, amount) => a + (b - a) * amount;

// Only values observed on consecutive Simfile ticks are interpolated.
export function blendAtmosphere(before, after, amount) {
  const fields = {};
  if (before.weather && after.weather) {
    const a = before.weather, b = after.weather;
    const weather = {};
    for (const key of ["cloud", "rain", "wet", "sun", "wind"]) weather[key] = blend(a[key], b[key], amount);
    const turn = wrap(b.direction - a.direction + 180, 360) - 180;
    weather.direction = wrap(a.direction + turn * amount, 360);
    fields.weather = weather;
  }
  if (before.daylight && after.daylight) {
    const a = before.daylight, b = after.daylight;
    const elapsed = (after.simTime - before.simTime) / 60;
    const delta = b.minute - a.minute;
    const clockMatches = Number.isFinite(elapsed) && elapsed >= 0 && Math.abs(wrap(elapsed - delta + 720, 1440) - 720) < .001;
    const advance = clockMatches ? elapsed : wrap(delta + 720, 1440) - 720;
    const minute = wrap(a.minute + advance * amount, 1440), light = blend(a.light, b.light, amount);
    fields.daylight = { minute, light, phase: daylightPhase(minute, light) };
  }
  return fields;
}
