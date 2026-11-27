import { daylightDeclarations } from "./daylight-package.js";
import { rendererRegistry } from "./renderers/index.js";
import { cityForecast, weatherDeclarations } from "./weather-package.js";

export function cityEnvironment(project) {
  if (!Array.isArray(project.teams) || !Array.isArray(project.people) || project.rootGroupId ||
      (project.projectType && project.projectType !== "society")) return false;
  return ["city", "metropolis", "roman-empire"].includes(rendererRegistry.resolve(project).id);
}

export function generatedCityWorld(project, world) {
  const times = project.people.flatMap(p => (p.trips || []).map(t => t.departure))
    .filter(t => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)).map(t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
  const start = project.liveSession?.startMinute ?? (times.length ? Math.max(0, Math.min(...times) - 10) : 420);
  world.clock.sim_per_tick = "5m";
  world.variables = { local_minute: { scope: "global", range: "0..1440", initial: start,
    derive: { eq: "mod(" + start + " + t / 60, 1440)" } } };
  if (project.liveSession?.daylight !== false) Object.assign(world.variables, daylightDeclarations(world, start).variables);
  if (project.liveSession?.weather !== false) {
    const forecast = weatherDeclarations(project.liveWeather || cityForecast, !!world.variables.daylight_light);
    Object.assign(world.variables, forecast.variables);
    world.generators = forecast.generators;
  }
  return world;
}

export function hasCityClock(world) {
  const time = world.variables?.local_minute;
  return Number.isFinite(time?.initial) && time.derive?.eq === "mod(" + time.initial + " + t / 60, 1440)";
}

// Only an intact package can be removed or changed by the simple controls.
// Hand-written fields continue to belong to the author's Simfile.
const same = (a, b) => a === b || (a && b && typeof a === "object" && typeof b === "object" &&
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => Object.hasOwn(b, k) && same(a[k], b[k])));
export const containsPackage = (world, spec) => Object.entries(spec).every(([section, entries]) =>
  Object.entries(entries).every(([id, value]) => same(world[section]?.[id], value)));

export function forecastState(project, world) {
  const forecast = project.liveWeather || cityForecast;
  const linked = !!world.variables?.weather_sun?.derive, spec = weatherDeclarations(forecast, linked);
  if (containsPackage(world, spec) && !Object.entries(world.generators || {}).some(([id, g]) =>
    Object.hasOwn(spec.variables, g.variable) && !Object.hasOwn(spec.generators, id))) return { mode: forecast.mode, forecast, linked };
  const native = Object.keys(world.variables || {}).some(k => k.startsWith("weather_")) ||
    Object.keys(world.generators || {}).some(k => k.startsWith("weather_"));
  return { mode: native ? "native" : "off" };
}

export function daylightState(world, start = 0) {
  if (containsPackage(world, daylightDeclarations(world, start))) return "on";
  return world.variables?.daylight_minute || world.variables?.daylight_light ? "native" : "off";
}
