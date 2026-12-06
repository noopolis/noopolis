import { parse } from "yaml";
import { vehicleDeclarations } from "./live-fleet.ts";
import type { FleetWorld } from "./live-fleet.ts";
import { roadSections, simfileAgentIds, tickMinutes, writtenWorld } from "@noopolis/model";
import type { ProjectFiles, SimActor, SimClock, SimNavigation } from "@noopolis/model";
import type { SessionInput, SessionSettings } from "./live-types.ts";

// The parts of the session's Simfile the input reads.
interface InputWorld extends FleetWorld {
  spawnfile?: string;
  clock: SimClock;
  actors?: Record<string, SimActor>;
  cohorts?: Record<string, unknown>;
  presence?: Record<string, string>;
  world?: { id?: string; [key: string]: unknown };
  variables?: Record<string, { scope?: string }>;
  bodies?: Record<string, { size?: unknown; place?: string }>;
  services?: Record<string, { mode?: string; terminal?: string; stops: { id: string; dwell_ticks?: unknown }[] }>;
  navigation?: SimNavigation & { foot_spacing?: number; foot_clearance?: Record<string, number>; foot_starts?: Record<string, number>; nodes?: unknown[]; changes?: unknown[] };
  places?: Record<string, unknown>;
}

export function sessionInput(files: Readonly<ProjectFiles>): SessionInput {
  const settings = JSON.parse(String(files["live-session.json"])) as SessionSettings;
  const world = files[settings.world];
  if (typeof world !== "string") throw Error("The session world is missing from this project.");
  const manifests = Object.fromEntries(Object.entries(files).filter((entry): entry is [string, string] => {
    const [path, text] = entry;
    return typeof text === "string" && (path === "browser-agents.json" || path === "Spawnfile" || path.endsWith("/Spawnfile"));
  }));
  // A world just compiled on this thread is the object its text was written from: no need to read it back.
  const parsed = (writtenWorld(world) ?? parse(world)) as InputWorld;
  if (settings.worldOnly && (parsed.spawnfile || manifests.Spawnfile || Object.keys(parsed.presence || {}).length || simfileAgentIds(parsed).length))
    throw Error("This world declares an organization. Include its Spawnfile in the session.");
  const segments = settings.world.split("/").slice(0, -1);
  const ref = parsed.spawnfile || (settings.world === "Simfile" ? "./Spawnfile" : "../Spawnfile");
  if (ref.startsWith("/") || /[:\\]/.test(ref)) throw Error("The linked Spawnfile must be inside this project.");
  for (const part of ref.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!segments.length) throw Error("The linked Spawnfile is outside this project.");
      segments.pop();
    } else segments.push(part);
  }
  if (segments.at(-1) === "Spawnfile") segments.pop();
  const organizationRoot = segments.join("/");
  if ((parsed.spawnfile || !settings.worldOnly) && !Object.hasOwn(manifests, [...segments, "Spawnfile"].join("/")))
    throw Error("The linked Spawnfile is missing from this project.");
  const variables = parsed.variables || {};
  const publicVariables = Object.keys(variables).filter(key => (variables[key]?.scope || "global") === "global");
  const bodySizes = parsed.bodies && Object.fromEntries(Object.entries(parsed.bodies).map(([id, body]) => [id, body.size]));
  const services = Object.entries(parsed.services || {});
  const transitStops = Object.fromEntries(services.map(([id, line]) => [id,
    Object.fromEntries(line.stops.map((stop, i) => {
      const label = settings.transitStopLabels?.[id]?.[stop.id];
      const fallback = line.mode === "bus" && /(^|\/)bus\//.test(stop.id) ? "Stop " + (i + 1) : stop.id;
      return [stop.id, typeof label === "string" && label.trim() ? label : fallback];
    }))]));
  const terminals = Object.fromEntries(services.flatMap(([id, line]) => {
    const stop = line.stops.find(stop => stop.id === line.terminal);
    return stop ? [[id, { stop: stop.id, dwell: stop.dwell_ticks }] as const] : [];
  }));
  const nav = parsed.navigation;
  const pedestrianClearance = nav?.foot_spacing && {
    minimum: Object.values(nav.foot_clearance || {}).reduce((min, size) => Math.min(min, size), nav.foot_spacing),
    starts: Object.fromEntries(Object.entries(nav.foot_starts || {}).map(([id, node]) => [id, nav.nodes?.[node]])),
  };
  const minutesPerTick = tickMinutes(parsed.clock);
  const clockSpeed = typeof parsed.clock.speed === "number" && Number.isFinite(parsed.clock.speed) && parsed.clock.speed > 0
    ? parsed.clock.speed
    : undefined;
  const effectiveSettings = settings.speed === undefined && clockSpeed !== undefined
    ? { ...settings, speed: clockSpeed }
    : settings;
  const cohortIds = Object.keys(parsed.cohorts ?? {}).sort();
  return { settings: effectiveSettings, world, manifests, seed: parsed.clock.seed, organizationRoot, publicVariables, places: parsed.places || {},
    minutesPerTick,
    ...(pedestrianClearance && { physicalWalk: true, pedestrianClearance }),
    ...(parsed.navigation && { roadSections: roadSections(parsed.navigation), roadChanges: parsed.navigation.changes ?? [] }),
    ...(bodySizes && { bodySizes }),
    ...(Object.keys(transitStops).length > 0 && { transitStops }),
    ...(Object.keys(terminals).length > 0 && { terminals }),
    ...(cohortIds.length > 0 && { cohortIds }),
    privateVehicles: vehicleDeclarations(parsed) };
}
