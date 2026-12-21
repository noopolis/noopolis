import { vehicleDeclarations } from "./live-fleet.ts";
import type { FleetWorld } from "./live-fleet.ts";
import { parseProjectWorld, referencedWorldFiles, roadSections, simfileAgentIds, stripComposedWorld, tickMinutes } from "@noopolis/model";
import type { ProjectFiles, SimActor, SimClock, SimCohort, SimGroup, SimNavigation } from "@noopolis/model";
import type { SessionGroupMeta, SessionInput, SessionSettings } from "./live-types.ts";
import { walkNodeHeights, walkNodePositions } from "./live-walk-links.ts";

export { referencedWorldFiles };

// The parts of the session's Simfile the input reads.
interface InputWorld extends FleetWorld {
  spawnfile?: string;
  clock: SimClock;
  actors?: Record<string, SimActor>;
  groups?: Record<string, SimGroup>;
  cohorts?: Record<string, SimCohort>;
  presence?: Record<string, string>;
  world?: { id?: string; [key: string]: unknown };
  variables?: Record<string, { scope?: string }>;
  bodies?: Record<string, { size?: unknown; place?: string }>;
  services?: Record<string, { mode?: string; terminal?: string; stops: { id: string; dwell_ticks?: unknown }[] }>;
  navigation?: SimNavigation & { foot_spacing?: number; foot_clearance?: Record<string, number>; foot_starts?: Record<string, number>; foot_places?: Record<string, Record<string, number>>; nodes?: unknown[]; changes?: unknown[] };
  places?: Record<string, unknown>;
}

const isManifest = (path: string): boolean => path === "Spawnfile" || path.endsWith("/Spawnfile");

/**
 * The files as the session reads them. An export whose root organization holds only its LLM agents names, in
 * live-session.json's `organization`, the one that seats everyone (preview/organization/Spawnfile): its manifests
 * stand in for the root ones, where the world links them. The exported preview/play.mjs does the same, so files it
 * already seated (no manifest left at that path) pass through unchanged.
 */
export function seatedFiles(files: Readonly<ProjectFiles>): Readonly<ProjectFiles> {
  const { organization } = JSON.parse(String(files["live-session.json"])) as SessionSettings;
  if (typeof organization !== "string" || !organization.endsWith("/Spawnfile") || typeof files[organization] !== "string") return files;
  const prefix = organization.slice(0, -"Spawnfile".length);
  const seated: ProjectFiles = {};
  for (const [path, body] of Object.entries(files)) {
    if (path.startsWith(prefix)) seated[path.slice(prefix.length)] = body;
    else if (!isManifest(path)) seated[path] = body;
  }
  return seated;
}

export function sessionInput(exported: Readonly<ProjectFiles>): SessionInput {
  const files = seatedFiles(exported);
  const settings = JSON.parse(String(files["live-session.json"])) as SessionSettings;
  const source = files[settings.world];
  if (typeof source !== "string") throw Error("The session world is missing from this project.");
  // The browser runs the world as authored: the composed-run blocks of an export are for `simfile run --view`.
  const world = stripComposedWorld(source);
  const manifests = Object.fromEntries(Object.entries(files).filter((entry): entry is [string, string] => {
    const [path, text] = entry;
    return typeof text === "string" && (path === "browser-agents.json" || isManifest(path));
  }));
  // A world just compiled on this thread is the object its text was written from: no need to read it back.
  const { world: resolvedWorld, sidecars } = parseProjectWorld(world === source ? files : { ...files, [settings.world]: world }, settings.world);
  const parsed = resolvedWorld as InputWorld;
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
  const stopDwells = Object.fromEntries(services.map(([id,line]) => [id, Object.fromEntries(line.stops
    .filter(stop => Number.isFinite(stop.dwell_ticks)).map(stop => [stop.id, Number(stop.dwell_ticks)]))]));
  const terminals = Object.fromEntries(services.flatMap(([id, line]) => {
    const stop = line.stops.find(stop => stop.id === line.terminal);
    return stop ? [[id, { stop: stop.id, dwell: stop.dwell_ticks }] as const] : [];
  }));
  const nav = parsed.navigation;
  const pedestrianClearance = nav?.foot_spacing && {
    minimum: Object.values(nav.foot_clearance || {}).reduce((min, size) => Math.min(min, size), nav.foot_spacing),
    starts: Object.fromEntries(Object.entries(nav.foot_starts || {}).map(([id, node]) => [id, nav.nodes?.[node]])),
    spots: Object.fromEntries(Object.entries(nav.foot_places || {}).map(([id, places]) => [id, Object.values(places).map((node) => nav.nodes?.[node])])),
  };
  const minutesPerTick = tickMinutes(parsed.clock);
  const walkNodes = walkNodePositions(nav?.nodes), walkHeights = walkNodeHeights(nav?.nodes);
  const clockSpeed = typeof parsed.clock.speed === "number" && Number.isFinite(parsed.clock.speed) && parsed.clock.speed > 0
    ? parsed.clock.speed
    : undefined;
  const effectiveSettings = settings.speed === undefined && clockSpeed !== undefined
    ? { ...settings, speed: clockSpeed }
    : settings;
  const cohortIds = Object.keys(parsed.cohorts ?? {}).sort();
  const namedLeaders: Record<string, string> = {};
  for (const [id, group] of Object.entries(parsed.groups ?? {})) {
    const leader = group.leader ?? group.members?.[0];
    if (leader) namedLeaders[id] = leader;
  }
  const tourSet = new Set<string>(
    (settings.crowdGroups ?? []).filter((g) => g.guide || g.kind === "tour").map((g) => g.cohort),
  );
  let totalCrowd = 0;
  let totalGroupedParties = 0;
  for (const [id, cohort] of Object.entries(parsed.cohorts ?? {})) {
    const count = typeof cohort.count === "number" ? cohort.count : 0;
    totalCrowd += count;
    const gs = cohort.group_size;
    if (typeof gs === "number" && gs >= 2) {
      totalGroupedParties += count / gs;
      if (gs >= 10) tourSet.add(id);
    } else if (gs && typeof gs === "object" && Array.isArray(gs.uniform) && gs.uniform.length === 2) {
      const [lo, hi] = gs.uniform;
      if (lo >= 2 && hi >= lo) {
        totalGroupedParties += count / ((lo + hi) / 2);
        if (lo >= 10) tourSet.add(id);
      }
    }
  }
  const tourCohorts = [...tourSet].sort();
  const crowdGroupRate = totalCrowd > 0 ? totalGroupedParties / totalCrowd : 0;
  const hasGroupMeta = Object.keys(namedLeaders).length > 0 || tourCohorts.length > 0 || crowdGroupRate > 0;
  const groupMeta: SessionGroupMeta | undefined = hasGroupMeta ? { namedLeaders, tourCohorts, crowdGroupRate } : undefined;
  return { settings: effectiveSettings, world, ...(Object.keys(sidecars).length > 0 && { worldFiles: sidecars }), manifests, seed: parsed.clock.seed, organizationRoot, publicVariables, places: parsed.places || {},
    minutesPerTick,
    ...(pedestrianClearance && { physicalWalk: true, pedestrianClearance }),
    ...(parsed.navigation && { roadSections: roadSections(parsed.navigation), roadChanges: parsed.navigation.changes ?? [] }),
    ...(walkNodes && { walkNodes }),
    ...(walkHeights && { walkHeights }),
    ...(bodySizes && { bodySizes }),
    ...(Object.keys(transitStops).length > 0 && { transitStops, stopDwells }),
    ...(Object.keys(terminals).length > 0 && { terminals }),
    ...(cohortIds.length > 0 && { cohortIds }),
    ...(groupMeta && { groupMeta }),
    privateVehicles: vehicleDeclarations(parsed) };
}
