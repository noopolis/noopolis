// The weather a live frame carries: the six levels every forecast writes, and what a climate adds (fog, gusts, cover
// and deck, temperature, humidity, rain rates, a front and shower cells) or a forecast states (ceiling, visibility, haze), kept only where they are well formed.
import type { WeatherCell, WeatherReading } from "@noopolis/model";

type Fields = Readonly<Record<string, unknown>>;
const fields = (v: unknown): Fields => (v && typeof v === "object" ? (v as Fields) : {});
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const unit = (n: unknown): number => (num(n) ? Math.max(0, Math.min(1, n)) : 0);
const wrap = (n: number, size: number): number => ((n % size) + size) % size;

const levels = ["fog", "gust", "cover", "deck", "humidity", "haze"] as const;
const rates = ["precip", "drizzle", "ceiling", "visibility"] as const;

export function liveWeather(w: Fields): WeatherReading {
  const out: WeatherReading = {
    cloud: unit(w.cloud), rain: unit(w.rain), wet: unit(w.wet), sun: unit(w.sun), wind: unit(w.wind),
    direction: num(w.direction) ? wrap(w.direction, 360) : 0,
  };
  for (const key of levels) if (num(w[key])) out[key] = unit(w[key]);
  for (const key of rates) if (num(w[key])) out[key] = Math.max(0, w[key]);
  if (num(w.temperature)) out.temperature = w.temperature;
  const f = fields(w.front);
  if (num(f.heading) && num(f.edge) && num(f.width) && num(f.rate)) out.front = { heading: f.heading, edge: f.edge, width: f.width, rate: f.rate };
  if (Array.isArray(w.cells)) {
    const cells: WeatherCell[] = [];
    for (const entry of w.cells) {
      const c = fields(entry);
      if (num(c.x) && num(c.z) && num(c.radius) && num(c.rate)) cells.push({ x: c.x, z: c.z, radius: c.radius, rate: c.rate });
    }
    if (cells.length) out.cells = cells;
  }
  return out;
}
