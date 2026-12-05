// The daylight a design's session opens with, read from its world before the session compiles, so a view can light
// its first frame as the first live frame will: night, dawn, day or dusk, and the street lamps on or off.
import { parse } from "yaml";
import { daylightState } from "./city-environment.ts";
import { daylightLight, daylightPhase } from "./daylight-package.ts";
import { simulationSource } from "./project-config.ts";
import type { Society } from "./schema.ts";
import type { SimWorld } from "./simfile.ts";

export interface OpeningDaylight { minute: number; light: number; phase: ReturnType<typeof daylightPhase> }

/** The daylight package's light at the session's first tick, or undefined when the world has no daylight package
 *  (none, or variables of its own whose values only the engine knows). */
export function openingDaylight(project: Society): OpeningDaylight | undefined {
  // Reading it writes and parses the design's Simfile, so each design reads it once.
  if (!read.has(project)) read.set(project, readOpening(project));
  return read.get(project);
}
const read = new WeakMap<Society, OpeningDaylight | undefined>();

function readOpening(project: Society): OpeningDaylight | undefined {
  const source = simulationSource(project);
  // Most worlds carry no daylight at all: no need to read them.
  if (!source.includes("daylight_light")) return undefined;
  let world: Partial<SimWorld> | null;
  try { world = parse(source) as Partial<SimWorld> | null; } catch { return undefined; }
  const clock = world?.variables?.local_minute, initial = Number(clock?.initial ?? 0);
  // The package counts from the world's clock when it has one, else from the start it was installed with.
  const start = project.liveSession?.startMinute ?? initial;
  if (!world || daylightState(world, start) !== "on") return undefined;
  // The engine samples its variables to six decimals.
  const minute = (((clock?.scope === "global" ? initial : start) % 1440) + 1440) % 1440, light = Math.round(daylightLight(minute) * 1e6) / 1e6;
  return { minute, light, phase: daylightPhase(minute, light) };
}
