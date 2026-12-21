// Arm B of a What if runs on arm A's compiled world: the same walk, road and lift networks, places, routes and
// services, with arm B's own rules, decisions and goals on top. A design compiles its networks from its own trips, so
// a change that drops one trip (a shop closing) would otherwise prune a different network, number its nodes apart
// and walk everyone a few millimetres apart from the first tick. Route and decision names come from what they name
// (live-routines.ts), so B's rules find A's routes by name. When B needs a route or place A's world lacks, there is
// no shared world: the caller runs B's own compile and the exact history check before the moment decides.
import type { SessionInput } from "./live-types.ts";

const DATA_BLOCK = /^data:\n(?: {2}.*\n)+/m;
const ROUTE_USE = /^\s+route: (\S+)$/gm;

const fileKeys = (input: SessionInput, name: string): Set<string> | undefined => {
  const text = Object.entries(input.worldFiles ?? {}).find(([path]) => path.endsWith("/" + name))?.[1];
  if (text === undefined) return undefined;
  const parsed: unknown = JSON.parse(text);
  return parsed && typeof parsed === "object" ? new Set(Object.keys(parsed)) : undefined;
};

/** Arm B's input on arm A's world, or why it cannot share it. */
export function forkInput(a: SessionInput, b: SessionInput): { input: SessionInput } | { unshared: string } {
  const dataA = DATA_BLOCK.exec(a.world)?.[0], dataB = DATA_BLOCK.exec(b.world)?.[0];
  if (!dataA || !dataB) return { unshared: "a world without data files" };
  const routes = fileKeys(a, "routes.json") ?? new Set<string>();
  const missing = [...b.world.matchAll(ROUTE_USE)].map((match) => match[1]!).filter((route) => !routes.has(route));
  if (missing.length) return { unshared: "arm B takes a route arm A's world has not: " + [...new Set(missing)].join(", ") };
  const placesA = fileKeys(a, "places.json"), placesB = fileKeys(b, "places.json") ?? new Set<string>();
  const newPlaces = [...placesB].filter((place) => !placesA?.has(place));
  if (newPlaces.length) return { unshared: "arm B has a place arm A's world has not: " + newPlaces.join(", ") };
  return { input: {
    ...a,
    world: b.world.replace(dataB, dataA),
    manifests: b.manifests,
    publicVariables: [...new Set([...a.publicVariables, ...b.publicVariables])],
    // A bulletin schedule changes no one's moves, so arm B keeps its own on arm A's world, even when it is empty (a
    // message withheld): arm A's schedule never leaks into B.
    settings: withTransmissions({ ...a.settings, ticks: Math.max(a.settings.ticks, b.settings.ticks) }, b.settings.transmissions),
  } };
}

function withTransmissions(settings: SessionInput["settings"], transmissions: SessionInput["settings"]["transmissions"]): SessionInput["settings"] {
  const rest = { ...settings };
  delete rest.transmissions;
  return transmissions ? { ...rest, transmissions } : rest;
}

const GENERATORS = /^generators:\n/m;
const sets = (world: string, variable: string): boolean => new RegExp("^    variable: " + variable + "$", "m").test(world);

/** The world with rain from `tick` on: generators named to run after every weather generator of the tick (Simfile runs
 *  them in id order) that hold the climate model's drizzle and cloud cover high. Before `tick` each adds exactly zero,
 *  so the world's history is unchanged. Undefined when the world has no climate weather to change. */
export function rainFrom(world: string, tick: number): string | undefined {
  if (!GENERATORS.test(world) || !sets(world, "weather_drizzle") || !sets(world, "weather_cover")) return undefined;
  const hold = (variable: string, level: number): string => "  weather_zz_what_if_" + variable.slice("weather_".length) + ":\n    kind: deterministic\n    variable: " + variable
    + "\n    set_eq: " + variable + " + step(" + (tick - 0.5) + ", tick) * (" + level + " - " + variable + ")\n";
  return world.replace(GENERATORS, (head) => head + hold("weather_cover", 0.95) + hold("weather_drizzle", 4));
}
