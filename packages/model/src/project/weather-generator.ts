// A stochastic weather generator in the spirit of WGEN and LARS-WG, written as plain Simfile content: a seasonal
// Markov chain of weather regimes (fair, overcast, frontal, showery), two-harmonic seasonal parameters, diurnal
// temperature and humidity cycles, wind with gusts, fog, drizzle, and moving weather systems: a front whose rain
// band sweeps across the world at a heading and speed, and short-lived shower cells drifting with the wind.
// Everything draws from the run seed. weather-field.ts computes the same rain and cover at any point; the
// variables below give them at the world's centre.
import { BAND_FADE, BAND_RISE, BAND_SHIELD, CELL_CLOUD, RAIN_SCALE } from "./weather-field.ts";
import { seasonalCurve, seasonalValue, type ClimatePreset, type Monthly } from "./weather-climate.ts";
import type { SimDeclarations, SimGenerator, SimVariable } from "./simfile.ts";

export interface ClimateOptions {
  // Seconds of simulated time per tick.
  tick: number;
  // Day of year (0 = 1 January) and local hour at tick 0.
  day: number;
  hour: number;
  // Multiply sunshine by daylight_light (the daylight package) instead of writing weather_sun from cloud alone.
  daylight?: boolean;
}

export const SHOWER_CELLS = 4;
// Side of the square around the centre in which shower cells live and wrap, km.
export const SHOWER_DOMAIN = 40;
// Hours a new front's leading edge takes to reach the centre, so the sky thickens first.
const FRONT_LEAD = 2;

// Seven significant digits, written without an exponent: the eq grammar reads plain decimals.
const n = (value: number): string => {
  const rounded = Number(value.toPrecision(7));
  return Math.abs(rounded) >= 1e-6 || rounded === 0 ? String(rounded) : rounded.toFixed(15).replace(/0+$/, "");
};
const v = (name: string): string => "weather_" + name;
const scalar = (initial: number, range: string): SimVariable =>
  initial ? { scope: "global", initial: Number(initial.toFixed(6)), range } : { scope: "global", range };
// Four significant digits for the seasonal curves' coefficients.
const coefficient = (value: number): string => String(Number(value.toPrecision(4)));
const set = (variable: string, set_eq: string, when?: string): SimGenerator =>
  ({ kind: "deterministic", variable, set_eq, ...(when && { when: { variable: when, above: 0.5 } }) });
// The regimes, each a 0/1 variable written right after the chain steps.
export const REGIMES = ["fair", "overcast", "frontal", "showery"] as const;
const is = (k: number): string => "weather_" + REGIMES[k];
// The fair regime's cloud cover (more in the afternoon, when the sun lifts fair-weather cumulus) and its cloud deck.
const fairCover = (afternoon: number): number => 0.12 + 0.4 * afternoon, FAIR_DECK = 0.05;
const smoothstep = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// One for the hours between rise and fall, easing in and out as the eq's smoothstep pair does.
const between = (x: number, rise0: number, rise1: number, fall0: number, fall1: number): number =>
  smoothstep(rise0, rise1, x) * (1 - smoothstep(fall0, fall1, x));

export function climateDeclarations(preset: ClimatePreset, { tick, day, hour, daylight = false }: ClimateOptions): Required<SimDeclarations> {
  const h = tick / 3600, days = "(" + n(day) + " + t / 86400)";
  const season = "(2 * pi * " + days + " / 365)";
  const clock = "mod(" + n(hour) + " + t / 3600, 24)";
  // Relaxation toward a target over tau hours, per tick.
  const relax = (tau: number): string => n(1 - Math.exp(-h / tau));
  const variables: Record<string, SimVariable> = {};
  const generators: Record<string, SimGenerator> = {};
  const add = (id: string, generator: SimGenerator): void => { generators["weather_" + id] = generator; };

  // Seasonal parameters: derived each tick from their two-harmonic curves over the season's cosines and sines.
  const angle0 = 2 * Math.PI * day / 365;
  for (const [name, eq, value] of [["c1", "cos", Math.cos(angle0)], ["s1", "sin", Math.sin(angle0)], ["c2", "cos", Math.cos(2 * angle0)], ["s2", "sin", Math.sin(2 * angle0)]] as const)
    variables[v("season_" + name)] = { scope: "global", initial: Number(value.toFixed(6)), range: "-1..1", derive: { eq: eq + "(" + (name.endsWith("2") ? "2 * " : "") + season + ")" } };
  const seasonal = (name: string, table: Monthly): string => {
    const curve = seasonalCurve(table), [a0, a1, b1, a2, b2] = curve;
    variables[v("k_" + name)] = { scope: "global", initial: Number(seasonalValue(curve, day).toFixed(6)), range: "-100..1000",
      derive: { eq: [a0, a1, b1, a2, b2].map(coefficient).map((c, i) => i ? c + " * weather_season_" + ["c1", "s1", "c2", "s2"][i - 1] : c).join(" + ") } };
    return "max(0, " + v("k_" + name) + ")";
  };
  const [tmean, range, humid, wind, fronts, frontHours, frontRate, cells, cellRate, convection, drizzle, fog] =
    (["temperature", "range", "humidity", "wind", "fronts", "frontHours", "frontRate", "cells", "cellRate", "convection", "drizzle", "fog"] as const)
      .map(key => seasonal(key.toLowerCase(), preset[key]));
  // The hour and its shapes, derived once per tick and read by the next tick's generators; each starts at its value
  // for the opening hour.
  const hour0 = ((hour % 24) + 24) % 24, opening = { afternoon: between(hour0, 10, 13, 16, 19) };
  const shapes: Record<string, [string, number]> = {
    hour: [clock, hour],
    afternoon: ["smoothstep(10, 13, weather_hour) * (1 - smoothstep(16, 19, weather_hour))", opening.afternoon],
    night: ["1 - smoothstep(8, 10, weather_hour) * (1 - smoothstep(19, 21, weather_hour))", 1 - between(hour0, 8, 10, 19, 21)],
    daytime: ["smoothstep(9, 11, weather_hour) * (1 - smoothstep(17, 19, weather_hour))", between(hour0, 9, 11, 17, 19)],
    diurnal: ["cos(2 * pi * (weather_hour - 15) / 24)", Math.cos(2 * Math.PI * (hour - 15) / 24)],
    windy: ["cos(2 * pi * (weather_hour - 14) / 24)", Math.cos(2 * Math.PI * (hour - 14) / 24)],
  };
  for (const [name, [eq, initial]] of Object.entries(shapes))
    variables[v(name)] = { scope: "global", initial: Number(initial.toFixed(6)), range: name === "hour" ? "0..24" : "-1..1", derive: { eq } };
  const afternoon = "weather_afternoon", night = "weather_night";

  Object.assign(variables, {
    weather_regime: scalar(0, "0..3"), weather_previous: scalar(0, "0..3"),
    weather_front_new: scalar(0, "0..1"), weather_front_speed: scalar(35, "0..150"), weather_front_hours: scalar(5, "0..48"),
    weather_front_rate: scalar(0, "0..60"), weather_front_heading: scalar(60, "-360..720"),
    weather_front_edge: scalar(5000, "-1000..5000"), weather_front_width: scalar(0, "0..3000"),
    weather_spawn: scalar(0, "0..1"), weather_spawn_x: scalar(0, "-100..100"), weather_spawn_z: scalar(0, "-100..100"),
    weather_spawn_size: scalar(0, "0..1"), weather_slot: scalar(SHOWER_CELLS, "0.." + SHOWER_CELLS),
    // The world opens in the fair regime, its sky already at that regime's cover and deck: the first look is clear.
    weather_murk: scalar(0, "-10..10"), weather_drizzle: scalar(0, "0..5"), weather_cover: scalar(fairCover(opening.afternoon), "0..1"),
    weather_deck: scalar(FAIR_DECK, "0..1"), weather_wet: scalar(0, "0..1"), weather_sun: scalar(1, "0..1"),
    weather_speed: scalar(preset.wind[0], "0..60"), weather_wind: scalar(0.3, "0..1"), weather_gust: scalar(0.4, "0..1"),
    weather_direction: scalar((preset.prevailing + 180) % 360, "-180..540"), weather_steer: scalar(preset.prevailing, "-180..540"),
    temperature: scalar(preset.temperature[0], "-40..50"), weather_anomaly: scalar(0, "-30..30"), weather_humidity: scalar(0.8, "0..1"),
    weather_fog_roll: scalar(0, "0..1"), weather_fog_on: scalar(0, "0..1"), weather_fog: scalar(0, "0..1"),
  });

  // 0. Regimes. A front arrives from any regime; a frontal regime ends once its band has passed the centre.
  const front = "(" + fronts + " * " + n(h / 24) + ")";
  const passed = "step(weather_front_width + 3, weather_front_edge)";
  const perHour = (rate: number | string): string => "(" + (typeof rate === "number" ? n(rate) : rate) + " * " + n(h) + ")";
  add("00_previous", set("weather_previous", "weather_regime"));
  add("01_regime", { kind: "markov", variable: "weather_regime", transitions: [
    [0, perHour(1 / 30), front, perHour(convection + " * " + afternoon)],
    [perHour(1 / 20), 0, front, perHour(1 / 60)],
    ["0.15 * " + passed, "0.3 * " + passed, 0, "0.55 * " + passed],
    [perHour(1 / 10), perHour(1 / 30), front, 0],
  ] });
  REGIMES.forEach((name, k) => {
    variables[v(name)] = scalar(k ? 0 : 1, "0..1");
    add("01_regime_" + k, set(v(name), "1 - step(0.5, abs(weather_regime - " + k + "))"));
  });
  add("02_front_new", set("weather_front_new", "weather_frontal * step(0.5, abs(weather_previous - 2))"));
  // 1. A new front draws its speed, duration, core rate and heading, then starts FRONT_LEAD hours away.
  const fresh = (name: string): string => v(name) + " * (1 - weather_front_new)";
  add("03_front_speed", set("weather_front_speed", fresh("front_speed")));
  add("04_front_speed", { kind: "stochastic", variable: "weather_front_speed", normal: [38, 9], when: { variable: "weather_front_new", above: 0.5 } });
  add("05_front_hours", set("weather_front_hours", fresh("front_hours")));
  add("06_front_hours", { kind: "stochastic", variable: "weather_front_hours", normal: [frontHours, "0.3 * " + frontHours], when: { variable: "weather_front_new", above: 0.5 } });
  add("07_front_rate", set("weather_front_rate", fresh("front_rate") + " + 0.5 * " + frontRate + " * weather_front_new"));
  add("08_front_rate", { kind: "stochastic", variable: "weather_front_rate", exponential: "0.5 * " + frontRate, when: { variable: "weather_front_new", above: 0.5 } });
  add("09_front_heading", set("weather_front_heading", fresh("front_heading") + " + (weather_steer + " + n(180 + preset.veer[2]) + ") * weather_front_new"));
  add("10_front_heading", { kind: "stochastic", variable: "weather_front_heading", normal: [0, 25], when: { variable: "weather_front_new", above: 0.5 } });
  const speed = "max(weather_front_speed, 10)";
  add("11_front_edge", set("weather_front_edge", "weather_front_new * " + n(-FRONT_LEAD) + " * " + speed + " + (1 - weather_front_new) * (weather_front_edge + " + speed + " * " + n(h) + ")"));
  add("12_front_width", set("weather_front_width", speed + " * clamp(weather_front_hours, 1, 16)"));

  // 2. Shower cells: at most one spawns per tick, into the first free slot, at a random place in the domain.
  const spawnRate = "(" + is(3) + " * " + cells + " + " + is(2) + " * 0.25 * " + cells + " + " + is(0) + " * 0.5 * " + cells + " * " + convection + " * 10 * " + afternoon + ")";
  const half = SHOWER_DOMAIN / 2;
  for (const [id, variable, low, high] of [["20", "spawn", 0, 1], ["21", "spawn_x", -half, half], ["22", "spawn_z", -half, half], ["23", "spawn_size", 0, 1]] as const) {
    add(id + "_" + variable, set(v(variable), "0"));
    add(id + "_" + variable + "_draw", { kind: "stochastic", variable: v(variable), uniform: [low, high] });
  }
  const free = (i: number): string => "step(weather_c" + i + "_life, weather_c" + i + "_age)";
  // The first free slot, or SHOWER_CELLS when every cell is alive.
  add("24_slot", set("weather_slot", Array.from({ length: SHOWER_CELLS }, (_, i) => i + " + " + SHOWER_CELLS + " * (1 - " + free(i) + ")")
    .reduce((acc, term) => "min(" + acc + ", " + term + ")")));
  add("25_spawning", set("weather_spawning", "1 - step(1 - exp(-" + spawnRate + " * " + n(h) + "), weather_spawn)"));
  variables.weather_spawning = scalar(0, "0..1");
  const spawning = "weather_spawning";
  // Cells drift with the steering wind, faster than the surface wind.
  const angle = "(weather_direction * pi / 180)";
  const drift = "(" + n(3.6 * 1.6 * h) + " * weather_speed + " + n(8 * h) + ")";
  const wrap = (coordinate: string): string => "mod(" + coordinate + " + " + n(half + 100 * SHOWER_DOMAIN) + ", " + n(SHOWER_DOMAIN) + ") - " + n(half);
  for (let i = 0; i < SHOWER_CELLS; i++) {
    const c = (name: string): string => "weather_c" + i + "_" + name, born = c("new");
    Object.assign(variables, {
      [born]: scalar(0, "0..1"), [c("x")]: scalar(0, "-100..100"), [c("z")]: scalar(0, "-100..100"), [c("age")]: scalar(1, "0..100"),
      [c("life")]: scalar(0, "0..10"), [c("peak")]: scalar(0, "0..200"), [c("size")]: scalar(0, "0..20"),
      [c("radius")]: scalar(0, "0..20"), [c("rate")]: scalar(0, "0..200"),
    });
    const keep = (name: string, value: string): string => born + " * (" + value + ") + (1 - " + born + ") * " + c(name);
    const p = "3" + i;
    add(p + "0_new", set(born, spawning + " * (1 - step(0.5, abs(weather_slot - " + i + ")))"));
    add(p + "1_x", set(c("x"), born + " * weather_spawn_x + (1 - " + born + ") * (" + wrap(c("x") + " + " + drift + " * sin(" + angle + ")") + ")"));
    add(p + "2_z", set(c("z"), born + " * weather_spawn_z + (1 - " + born + ") * (" + wrap(c("z") + " - " + drift + " * cos(" + angle + ")") + ")"));
    add(p + "3_age", set(c("age"), "(1 - " + born + ") * (" + c("age") + " + " + n(h) + ")"));
    add(p + "4_life", set(c("life"), keep("life", "0.5 + weather_spawn_size")));
    add(p + "5_peak", set(c("peak"), keep("peak", cellRate + " * (0.4 + 1.8 * weather_spawn_size * weather_spawn_size)")));
    add(p + "6_size", set(c("size"), keep("size", "1.5 + 3.5 * weather_spawn_size")));
    const envelope = "sin(pi * clamp(" + c("age") + " / max(" + c("life") + ", 0.01), 0, 1))";
    add(p + "7_radius", set(c("radius"), c("size") + " * (0.55 + 0.45 * " + envelope + ")"));
    add(p + "8_rate", set(c("rate"), c("peak") + " * " + envelope));
  }

  // 3. Drizzle under an overcast regime, switched by slow murk noise, and cloud cover relaxing toward its regime.
  add("40_murk", { kind: "deterministic", variable: "weather_murk", delta_eq: "-weather_murk * " + n(h / 1.5) });
  add("41_murk", { kind: "stochastic", variable: "weather_murk", normal: [0, n(Math.sqrt(2 * h / 1.5))] });
  add("42_drizzle", set("weather_drizzle", is(1) + " * " + drizzle + " * step(1.4, weather_murk)"));
  const coverTarget = "(" + is(0) + " * (" + n(fairCover(0)) + " + " + n(fairCover(1) - fairCover(0)) + " * " + afternoon + ") + " + is(1) + " * 0.93 + " + is(2) + " * 0.7 + " + is(3) + " * 0.55 + 0.06 * weather_murk)";
  add("43_cover", set("weather_cover", "weather_cover + (" + coverTarget + " - weather_cover) * " + relax(1.5)));
  const deckTarget = "(" + is(1) + " + " + is(2) + " * 0.95 + " + is(3) + " * 0.15 + " + is(0) + " * " + n(FAIR_DECK) + ")";
  add("44_deck", set("weather_deck", "weather_deck + (" + deckTarget + " - weather_deck) * " + relax(1.5)));

  // 4. Rain and cloud at the centre, derived from this tick's state: drizzle, the band at its depth behind the
  // leading edge (u, in band widths), and each cell at its distance (d, in radii).
  const derived = (name: string, range: string, eq: string): void => { variables[v(name)] = { scope: "global", range, derive: { eq } }; };
  derived("front_u", "-1000000..1000000", "weather_front_edge / max(weather_front_width, 0.1)");
  const u = "weather_front_u";
  const band = "weather_front_rate * smoothstep(0, " + n(BAND_RISE) + ", " + u + ") * (1 - smoothstep(" + n(BAND_FADE) + ", 1, " + u + "))";
  const shield = "step(0, " + u + ") * (1 - smoothstep(1, 1.25, " + u + ")) + (1 - step(0, " + u + ")) * (1 - smoothstep(0, " + n(BAND_SHIELD) + ", -" + u + "))";
  const cellTerms = Array.from({ length: SHOWER_CELLS }, (_, i) => {
    const c = (name: string): string => "weather_c" + i + "_" + name;
    derived("c" + i + "_d", "0..1000000", "sqrt(" + c("x") + " ** 2 + " + c("z") + " ** 2) / max(" + c("radius") + ", 0.01)");
    return { rain: c("rate") + " * max(0, 1 - " + c("d") + " ** 2) ** 2",
      tower: "(1 - smoothstep(1, " + n(CELL_CLOUD) + ", " + c("d") + ")) * smoothstep(0, 0.5, " + c("rate") + ")" };
  });
  derived("precip", "0..200", ["weather_drizzle", band, ...cellTerms.map(term => term.rain)].join(" + "));
  derived("rain", "0..1", "1 - exp(-weather_precip / " + n(RAIN_SCALE) + ")");
  derived("cloud", "0..1", ["weather_cover", shield, ...cellTerms.map(term => term.tower)].reduce((acc, term) => "max(" + acc + ", " + term + ")"));

  // 5. Wind: speed relaxes toward a regime and diurnal target with noise; gusts; the direction it blows toward
  // relaxes toward the regime's prevailing direction, wrapping at 360.
  const windTarget = wind + " * (" + is(0) + " * 0.83 + " + is(1) + " * 1.06 + " + is(2) + " * 1.61 + " + is(3) + " * 1.4) * (1 + 0.18 * weather_windy)";
  add("60_speed", set("weather_speed", "weather_speed + (" + windTarget + " - weather_speed) * " + relax(1)));
  add("61_speed", { kind: "stochastic", variable: "weather_speed", normal: [0, n(0.9 * Math.sqrt(2 * h))] });
  add("62_wind", set("weather_wind", "clamp(weather_speed / 14, 0, 1)"));
  add("63_gust", set("weather_gust", "clamp((weather_speed * 1.55 + 3 * " + is(3) + " + 0.6 * weather_precip) / 30, 0, 1)"));
  // The large-scale flow wanders slowly around the prevailing direction; each regime backs or veers from it.
  add("64_steer", set("weather_steer", "mod(weather_steer + (mod(" + n(preset.prevailing) + " - weather_steer + 540, 360) - 180) * " + relax(72) + " + 360, 360)"));
  add("64_steer_draw", { kind: "stochastic", variable: "weather_steer", normal: [0, n(20 * Math.sqrt(h))] });
  add("64_steer_wrap", set("weather_steer", "mod(weather_steer + 360, 360)"));
  const offset = preset.veer.map((deg, k) => is(k) + " * " + n(deg)).join(" + ");
  const target = "(weather_steer + 180 + " + offset + ")";
  add("65_direction", set("weather_direction", "mod(weather_direction + (mod(" + target + " - weather_direction + 900, 360) - 180) * " + relax(3) + " + 360, 360)"));
  add("65_direction_draw", { kind: "stochastic", variable: "weather_direction", normal: [0, n(12 * Math.sqrt(h))] });
  add("66_direction", set("weather_direction", "mod(weather_direction + 360, 360)"));

  // 6. Air: the seasonal mean, a day-to-day anomaly, and a diurnal cycle damped by cloud; humidity mirrors it.
  const tau = 36;
  add("70_anomaly", { kind: "deterministic", variable: "weather_anomaly", delta_eq: "-weather_anomaly * " + n(h / tau) });
  add("71_anomaly", { kind: "stochastic", variable: "weather_anomaly", normal: [0, n(preset.anomaly * Math.sqrt(2 * h / tau))] });
  const amplitude = "0.5 * " + range + " * (1.33 - 0.5 * weather_cloud)", diurnal = "weather_diurnal";
  add("72_temperature", set("temperature", tmean + " + weather_anomaly + " + amplitude + " * " + diurnal));
  add("73_humidity", set("weather_humidity", "clamp(" + humid + " / 100 - 0.03 * " + amplitude + " * " + diurnal + " + 0.06 * (weather_cloud - 0.66) + 0.08 * weather_rain, 0.25, 1)"));

  // 7. Fog forms on calm, clearish nights and lifts with the morning sun, wind or rain.
  add("80_fog_roll", set("weather_fog_roll", "0"));
  add("81_fog_roll", { kind: "stochastic", variable: "weather_fog_roll", uniform: [0, 1] });
  const onset = "(" + fog + " * " + night + " * (1 - smoothstep(2, 4, weather_speed)) * (1 - 0.6 * weather_cloud) * (1 - " + is(2) + ") * " + n(h) + ")";
  const lift = "max(weather_daytime, step(5, weather_speed), step(0.3, weather_precip))";
  add("82_fog_on", set("weather_fog_on", "max(weather_fog_on, 1 - step(" + onset + ", weather_fog_roll)) * (1 - " + lift + ")"));
  add("83_fog", set("weather_fog", "weather_fog + (weather_fog_on - weather_fog) * " + relax(0.75)));

  // 8. Ground and sun: rain soaks the ground; sun and wind dry it.
  add("90_ground", { kind: "deterministic", variable: "weather_wet", delta_eq: n(h * 12) + " * (0.32 * weather_rain - 0.035 - 0.1 * weather_sun - 0.035 * weather_wind)" });
  const sunshine = "clamp(1 - weather_cloud - 0.12 * weather_rain, 0, 1) * (1 - 0.7 * weather_fog)";
  if (daylight) variables.weather_sun = { ...scalar(1, "0..1"), derive: { eq: "daylight_light * " + sunshine } };
  else add("91_sun", set("weather_sun", sunshine));
  return { variables, generators };
}
