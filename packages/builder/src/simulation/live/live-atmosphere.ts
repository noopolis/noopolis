import { daylightPhase } from "@noopolis/model";
import type { LiveDaylight, LiveFrame, LiveWeather } from "./live-types.ts";

const wrap = (value: number, period: number): number => ((value % period) + period) % period;
const blend = (a: number, b: number, amount: number): number => a + (b - a) * amount;
const blendedKeys = ["cloud", "rain", "wet", "sun", "wind"] as const;
const optionalKeys = ["fog", "gust", "cover", "deck", "humidity", "temperature", "precip", "drizzle", "ceiling", "visibility", "haze"] as const;

type Atmosphere = Pick<LiveFrame, "weather" | "daylight" | "simTime">;

// Only values observed on consecutive Simfile ticks are interpolated.
export function blendAtmosphere(before: Atmosphere, after: Atmosphere, amount: number): { weather?: LiveWeather; daylight?: LiveDaylight } {
  const fields: { weather?: LiveWeather; daylight?: LiveDaylight } = {};
  if (before.weather && after.weather) {
    const a = before.weather, b = after.weather;
    const weather: LiveWeather = { cloud: 0, rain: 0, wet: 0, sun: 0, wind: 0, direction: 0 };
    for (const key of blendedKeys) weather[key] = blend(a[key], b[key], amount);
    const turn = wrap(b.direction - a.direction + 180, 360) - 180;
    weather.direction = wrap(a.direction + turn * amount, 360);
    for (const key of optionalKeys) {
      const from = a[key], to = b[key];
      if (from !== undefined && to !== undefined) weather[key] = blend(from, to, amount);
      else if (to !== undefined) weather[key] = to;
    }
    // A front sweeps and showers drift between ticks; a front that turned or cells that came and went step.
    // A jump of more than 10 km is a new front, a respawned cell or a cell wrapping round the shower domain.
    if (b.front) weather.front = a.front && Math.abs(a.front.heading - b.front.heading) < 1e-6 && Math.abs(a.front.edge - b.front.edge) < 10
      ? { heading: b.front.heading, edge: blend(a.front.edge, b.front.edge, amount), width: blend(a.front.width, b.front.width, amount),
        rate: blend(a.front.rate, b.front.rate, amount) }
      : b.front;
    if (b.cells) weather.cells = a.cells?.length === b.cells.length
      ? b.cells.map((cell, i) => {
        const from = a.cells?.[i] ?? cell;
        if (Math.abs(from.x - cell.x) > 10 || Math.abs(from.z - cell.z) > 10) return cell;
        return { x: blend(from.x, cell.x, amount), z: blend(from.z, cell.z, amount), radius: blend(from.radius, cell.radius, amount),
          rate: blend(from.rate, cell.rate, amount) };
      })
      : b.cells;
    fields.weather = weather;
  }
  if (before.daylight && after.daylight) {
    const a = before.daylight, b = after.daylight;
    const elapsed = (Number(after.simTime) - Number(before.simTime)) / 60;
    const delta = b.minute - a.minute;
    const clockMatches = Number.isFinite(elapsed) && elapsed >= 0 && Math.abs(wrap(elapsed - delta + 720, 1440) - 720) < .001;
    const advance = clockMatches ? elapsed : wrap(delta + 720, 1440) - 720;
    const minute = wrap(a.minute + advance * amount, 1440), light = blend(a.light, b.light, amount);
    fields.daylight = { minute, light, phase: daylightPhase(minute, light) };
  }
  return fields;
}
