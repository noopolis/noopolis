// The exported project checks bundle this module's runtime code (scripts/build-project-checks.ts),
// so type changes here must not change the emitted JavaScript.
import { daylightDeclarations } from "./daylight-package.ts";
import { rendererRegistry } from "../skins/renderers.ts";
import { DEFAULT_STREET_LEAD_MINUTES, DEFAULT_STREET_TICK } from "../skins/travel-speeds.ts";
import { cityForecast, weatherDeclarations, type WeatherClock } from "./weather-package.ts";
import { tickSeconds } from "./sim-time.ts";
import type { Forecast, Society } from "./schema.ts";
import type { SimDeclarations, SimVariable, SimWorld } from "./simfile.ts";

export function cityEnvironment(project: Society): boolean {
  if (!Array.isArray(project.teams) || !Array.isArray(project.people) || project.rootGroupId ||
      (project.projectType && project.projectType !== "society")) return false;
  return rendererRegistry.resolve(project).engine === "street";
}

export function generatedCityWorld(project: Society, world: SimWorld): SimWorld {
  const times = project.people.flatMap(p => (p.trips || []).map(t => t.departure))
    .filter(t => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)).map(t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
  const start = project.liveSession?.startMinute ?? (times.length ? Math.max(0, Math.min(...times) - DEFAULT_STREET_LEAD_MINUTES) : 420);
  const seconds = project.liveSession?.simSecondsPerTick;
  world.clock.sim_per_tick = seconds === undefined ? DEFAULT_STREET_TICK : seconds + "s";
  world.variables = { local_minute: { scope: "global", range: "0..1440", initial: start,
    derive: { eq: "mod(" + start + " + t / 60, 1440)" } } };
  if (project.liveSession?.daylight !== false) Object.assign(world.variables as object, daylightDeclarations(world, start).variables);
  if (project.liveSession?.weather !== false) {
    const forecast = weatherDeclarations(project.liveWeather || cityForecast, !!world.variables.daylight_light, weatherClock(world));
    Object.assign(world.variables as object, forecast.variables);
    world.generators = forecast.generators;
  }
  return world;
}

// The climate generator's calendar in a world: seconds per tick and the local minute at tick 0.
export function weatherClock(world: Partial<SimWorld>): WeatherClock {
  let tick = 300;
  try { if (world.clock) tick = tickSeconds(world.clock); } catch { /* an unreadable clock keeps the default */ }
  const minute = (world.variables?.local_minute as SimVariable | undefined)?.initial;
  return { tick, minute: Number.isFinite(minute) ? Number(minute) : 420 };
}

export function hasCityClock(world: Partial<SimWorld>): boolean {
  const time = world.variables?.local_minute as SimVariable;
  return Number.isFinite(time?.initial) && time.derive?.eq === "mod(" + time.initial + " + t / 60, 1440)";
}

// Only an intact package can be removed or changed by the simple controls.
// Hand-written fields continue to belong to the author's Simfile.
const same = (a: unknown, b: unknown): unknown => a === b || (a && b && typeof a === "object" && typeof b === "object" &&
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => Object.hasOwn(b, k) && same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])));
export const containsPackage = (world: Partial<SimWorld>, spec: SimDeclarations): boolean => Object.entries(spec).every(([section, entries]) =>
  Object.entries(entries as object).every(([id, value]) => same((world[section] as Record<string, unknown> | undefined)?.[id], value)));

export function forecastState(project: Pick<Society, "liveWeather">, world: Partial<SimWorld>): { mode: string | undefined; forecast?: Forecast; linked?: boolean } {
  const forecast = project.liveWeather || cityForecast;
  const linked = !!world.variables?.weather_sun?.derive, spec = weatherDeclarations(forecast, linked, weatherClock(world));
  if (containsPackage(world, spec) && !Object.entries(world.generators || {}).some(([id, g]) =>
    Object.hasOwn(spec.variables, g.variable) && !Object.hasOwn(spec.generators, id))) return { mode: forecast.mode, forecast, linked };
  const native = Object.keys(world.variables || {}).some(k => k.startsWith("weather_")) ||
    Object.keys(world.generators || {}).some(k => k.startsWith("weather_"));
  return { mode: native ? "native" : "off" };
}

export function daylightState(world: Partial<SimWorld>, start = 0): "on" | "native" | "off" {
  if (containsPackage(world, daylightDeclarations(world, start))) return "on";
  return world.variables?.daylight_minute || world.variables?.daylight_light ? "native" : "off";
}
