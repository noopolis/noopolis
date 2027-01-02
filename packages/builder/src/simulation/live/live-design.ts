import { writeDesign, civicDecisions, ownChoice, installCivicVariables, sceneKind, withDailyPlans, parseProjectWorld, projectBehavior, readPublicTransport, tripSites, simfileAgentIds, simulationSource, tickMinutes, cityEnvironment, daylightState, forecastState, hasCityClock, withMeetings,
  installRoadChanges, navigationCorridorClasses, prefixSidecarFiles, resolvedCorridorTable, roadSections, streetWorldPackage, tripPlace, upgradeSimfileSource } from "@noopolis/model";
import type { ProjectFiles, PublicTransport, Society } from "@noopolis/model";
import { parse } from "yaml";
import {
  behaviors, hasCityTransitLines, installCityTraffic, installCityTransit, installStreetService, installTransitServices,
  installStreetNavigation, installPedestrianNavigation,
} from "../../worlds/contract/index.ts";
import { installStreetClearance } from "./street-clearance.ts";
import { addPopulationPresence, sourceWithPopulation } from "./world-population-presence.ts";
import { finalizeGroupProfiles } from "./live-group-guards.ts";
import { bindAllPlaceWalkNodes, scriptedClimb, installResidentGoals, prepareGoalWorld } from "./live-goals.ts";
import { addNarrowPassages } from "./live-passages.ts";
import { installPopulationCohorts } from "./live-population.ts";
import { crowdTicks, openCrowdDay } from "./opening-day.ts";
import { addRoutines, decisionChoices, restoreParking } from "./live-routines.ts";
import { installSteeredAgents, steeredStarts, withoutSteeredTrips } from "./live-steered.ts";
import { installSteeredRides } from "./steered-rides.ts";
import { civicDay, withCivicRoutines } from "./live-civic.ts";
import type { LiveDecision, LiveWorld } from "./live-routines.ts";
import { liveStreets } from "./live-streets.ts";
import { MAX_WORLD_TICKS, sessionPassTicks } from "./live-passes.ts";
import type { SessionSettings, SessionTransport } from "./live-types.ts";
import { sessionTransmissions } from "./live-transmission-schedule.ts";

const pretty = (value: unknown): string => JSON.stringify(value, null, 2) + "\n";
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

// Preserves explicit real lines, or legacy bus count and rail mode.
// When a project with `lines` is relocated to a world without baked real lines, synthesize
// legacy bus/rail flags from its modes so grid and unconverted worlds still run transit.
function sessionTransport({ lines, buses, rail }: PublicTransport, realLines: boolean): SessionTransport {
  if (lines?.length) {
    if (realLines) return { lines };
    const hasBus = lines.some((l) => l.mode === "bus");
    const hasTram = lines.some((l) => l.mode === "tram");
    const hasRail = hasTram || lines.some((l) => l.mode === "train" || l.mode === "subway");
    return {
      ...(hasBus && { buses: {} }),
      ...(hasRail && { rail: { mode: hasTram ? "tram" : "train" } }),
    };
  }
  const mode = rail?.mode;
  return { ...(buses && { buses: buses.count === undefined ? {} : { count: buses.count } }),
    ...((mode === "train" || mode === "tram") && { rail: { mode } }) };
}

/** A crowd that comes in while its session already plays without it. The compile gives the session with its crowd from the
 *  start, as it is on every later day, and sets both of these for one with a crowd. */
export interface LateCrowd {
  people?: number;
  /** The files that differ when the crowd comes in at `earliest` or as soon after as its day can open; none for a tick
   *  at the session's start. For one call: it opens the day in place. */
  open?(earliest: number): Record<string, string> | undefined;
}

// A one-choice decision takes the session's action chance.
function weighDecisions(decisions: LiveDecision[], chance: number): void {
  for (const decision of decisions) {
    const choices = decision.choices;
    if (!Array.isArray(choices) || choices.length !== 1) continue;
    const only: unknown = choices[0];
    const action = isRecord(only) && isRecord(only.action) ? only.action : undefined;
    if (!action || action.type === "wait") continue;
    decision.choices = decisionChoices(action, chance);
  }
}

// The preview session files (the world, browser-agents.json and live-session.json) for a project; without `crowd`,
// the same files with no crowd placed, which play while the whole session compiles. With `late`, the crowd
// comes in after the session's start.
export function liveSessionFiles(declared: Society, projectFiles: Readonly<ProjectFiles>, crowd = true, late?: LateCrowd, legacyOpening = false): Record<string, string> {
  // Everyone without trips of their own lives the day their home and workplace give them (whereabouts.ts); the rules
  // in force then reshape those days below.
  const hearing = declared.civics?.hearing;
  if (hearing) {
    const agents = [...new Set([...(declared.liveSession?.agents ?? []), ...hearing.activities.map(p => p.actor),
      ...(declared.civics?.policing?.assignments ?? []).map(a => a.officer)])];
    declared = { ...declared, liveSession: { ...declared.liveSession, agents } };
  }
  const planned = sceneKind(declared) === "hierarchy" ? declared : withDailyPlans(declared), unruled = withoutSteeredTrips(planned);
  const authoredSimfile = typeof projectFiles.Simfile === "string" ? upgradeSimfileSource(projectFiles.Simfile) : undefined;
  const source = authoredSimfile || simulationSource(unruled);
  const world = (authoredSimfile
    ? parseProjectWorld({ ...projectFiles, Simfile: authoredSimfile }, "Simfile").world
    : parse(source)) as LiveWorld;
  // The groups that meet on the day the session plays send their members there; then the rules reshape every day.
  const opening = declared.liveSession?.startMinute ?? world.variables?.local_minute?.initial ?? 0;
  const met = withMeetings(unruled, civicDay(declared), opening), project = withCivicRoutines(met, opening);
  const worldOnly = !project.people.length;
  const authored = Boolean(world.places || world.presence || world.routes);
  const path = worldOnly || (authored && authoredSimfile) ? "Simfile" : "preview/Simfile";
  const warnings: string[] = [];
  const decisions: LiveDecision[] = structuredClone(project.liveDecisions || []);
  const behavior = projectBehavior(project, behaviors.preset);
  const getStreets = liveStreets(project, legacyOpening);
  const realTransit = !authored && hasCityTransitLines(project);
  let timing = { startMinute: world.variables?.local_minute?.initial ?? 0, ticks: 30 };
  if (worldOnly) {
    if (Object.keys(world.presence || {}).length || simfileAgentIds(world).length || decisions.length)
      throw Error("Add the agents named in this simulation to start their session.");
    if (world.spawnfile && !["./Spawnfile", "Spawnfile", "."].includes(world.spawnfile)) throw Error("Open the linked Spawnfile to include its agents.");
    delete world.spawnfile;
  } else if (!authored) {
    if (realTransit) {
      timing = prepareGoalWorld(project, world);
      const sites = tripSites(project);
      const people = project.people.flatMap((person) => {
        const trips = (person.trips ?? []).filter((trip) => {
          const to = tripPlace(trip.to, person, sites);
          return !!to && scriptedClimb(getStreets, person, trip, to);
        });
        return trips.length ? [{ ...person, trips }] : [];
      });
      if (people.length) {
        const visit = addRoutines({ ...project, people }, world, decisions, warnings, behavior, getStreets);
        timing = { startMinute: Math.min(timing.startMinute, visit.startMinute), ticks: Math.max(timing.ticks, visit.ticks) };
      }
    } else timing = addRoutines(project, world, decisions, warnings, behavior, getStreets);
  }
  const steered = !authored && !worldOnly && installSteeredAgents(project, world, getStreets()?.city.residentScale, steeredStarts(planned, opening));
  if (hearing) {
    if (!steered || !declared.liveSession?.ticks) throw Error("A hearing needs a finite generated city session.");
    for (const plan of hearing.activities) (world.presence ??= {})[plan.actor] = plan.place;
  }
  const addedPopulation = crowd && authored && !worldOnly && addPopulationPresence(project, world);
  const installedStreetService = installStreetService(project.liveSession ? { liveSession: project.liveSession } : {}, world);
  if (path !== "Simfile") world.spawnfile = "../" + (world.spawnfile || "Spawnfile").replace(/^\.\//, "");
  const settings = project.liveSession || {};
  const daily = cityEnvironment(project) && (!project.worldFiles?.Simfile || (!authored && hasCityClock(world)));
  // A session runs open-ended unless the design sets a length: `ticks` is then its first pass (see sessionPassTicks).
  const limited = settings.ticks !== undefined;
  const ticks = settings.ticks ?? (daily ? Math.max(timing.ticks, Math.ceil(1440 / tickMinutes(world.clock))) : timing.ticks);
  if (!Number.isSafeInteger(ticks) || ticks < 1 || ticks > MAX_WORLD_TICKS) throw Error("Use a session length of 1 to 100,000 ticks.");
  const chance = settings.mode === "weighted" ? Number(settings.chance ?? 70) : 100;
  if (!Number.isFinite(chance) || chance < 0 || chance > 100) throw Error("Action chance must be between 0 and 100.");
  weighDecisions(decisions, chance);
  // The agenda's law changes and reports always happen: the action chance does not weigh them.
  const civicChanged = !worldOnly && installCivicVariables(world, project);
  const clock = { startMinute: settings.startMinute ?? timing.startMinute, minutesPerTick: tickMinutes(world.clock) };
  const agenda = worldOnly ? [] : civicDecisions(project, clock);
  for (const decision of agenda) {
    if (limited && decision.tick >= ticks) warnings.push("The agenda item " + decision.id.slice(6) + " comes after the session ends.");
    if (!hearing) decisions.push({ ...decision });
  }
  const explicitSpeed = typeof settings.speed === "number" && Number.isFinite(settings.speed) && settings.speed > 0
    ? settings.speed
    : undefined;
  const session: SessionSettings = {
    version: 1,
    ...(hearing && project.civics && { hearing: { civics: { ...project.civics, hearing }, decisions: agenda,
      people: project.people, teams: project.teams } }),
    ...(declared.dynamics && { sceneDesign: writeDesign(declared), speed: Math.max(1, tickMinutes(world.clock) * 30) }),
    world: path,
    ticks,
    ...(!limited && { passTicks: sessionPassTicks(ticks, tickMinutes(world.clock)) }),
    ...(explicitSpeed !== undefined ? { speed: explicitSpeed } : {}),
    startMinute: clock.startMinute,
    warnings,
  };
  const transport = readPublicTransport(project);
  if (transport) session.publicTransport = sessionTransport(transport, realTransit);
  const forecast = forecastState(project, world).forecast;
  const lighting = daylightState(world, session.startMinute);
  const environment = {
    ...(forecast ? { weather: forecast } : settings.weather === false && { weather: false }),
    ...(lighting === "on" ? { daylight: true } : settings.daylight === false && { daylight: false }),
  };
  if (Object.keys(environment).length) session.environment = environment;
  if (worldOnly) session.worldOnly = true;
  if (["cloud", "rain", "wet", "sun", "wind", "direction"].every(key => world.variables?.["weather_" + key]?.scope === "global"))
    session.capabilities = ["weather"];
  if (world.variables?.daylight_minute?.scope === "global" && world.variables?.daylight_light?.scope === "global")
    (session.capabilities ??= []).push("daylight");
  const sites = tripSites(project);
  const byId = new Map(sites.map(site => [site.id, site]));
  const groups = new Set([project.id, ...sites.map(site => site.id)]);
  const anchors: Record<string, string> = {}, unmapped: string[] = [];
  for (const [id, place] of Object.entries(world.places || {})) {
    const label = typeof place.label === "string" ? place.label : undefined;
    const target = settings.anchors?.[id] || byId.get(id)?.anchor ||
      (groups.has(id) ? id : sites.find(site => site.name.toLowerCase() === label?.toLowerCase())?.id);
    if (target && groups.has(target.split("/")[0] ?? "")) { if (target !== id) anchors[id] = target; }
    else { unmapped.push(id); warnings.push("Choose a scene location for " + (label || id) + " in Session settings."); }
  }
  if (Object.keys(anchors).length) session.anchors = anchors;
  if (unmapped.length) session.unmapped = unmapped;
  if (settings.checks?.length) session.checks = settings.checks;
  // Scheduled TV bulletins and chat messages, placed on the run's ticks with each resident's home as the world names it.
  const scheduled = sessionTransmissions(project, clock, anchors);
  if (scheduled) session.transmissions = scheduled;
  if (authored && settings.parking) session.parking = structuredClone(settings.parking) as Record<string, Record<string, string>>;
  if (authored && !worldOnly) restoreParking(world, session, getStreets);
  const hasClearance = !worldOnly && !realTransit && installStreetClearance(project, world, session, getStreets);
  const hasService = realTransit
    ? false
    : installTransitServices(world, session, getStreets, () => tickMinutes(world.clock), authored, behavior);
  const hasNavigation = installStreetNavigation(world, session, getStreets, authored, !!session.publicTransport && hasService);
  const hasRealTransit = realTransit && installCityTransit(
    project, world, session, getStreets()?.city.residentScale ?? 1, tickMinutes(world.clock),
    legacyOpening,
  );
  const hasResidentGoals = realTransit && !worldOnly && installResidentGoals(project, world, session, getStreets,
    project === met ? undefined : new Map(met.people.map((person) => [person.id, person.trips])), legacyOpening);
  // A steered resident walks the network to wherever its mind sends it, so every place stands on a walk node.
  // Only people who decide for themselves share the exits of a building. Other runs, and the oldest saves, lay the
  // walks inside the buildings first.
  const shared = ownChoice(declared) && !legacyOpening;
  if (steered && shared) bindAllPlaceWalkNodes(world, session, getStreets());
  const hasPedestrian = !authored && !worldOnly && installPedestrianNavigation(project, world, session, () => getStreets() ?? null, !shared);
  if (steered && !shared) bindAllPlaceWalkNodes(world, session, getStreets(), true);
  // The lines reach their day's places from the spots where they stand there. Other runs have no such rides.
  if (steered && hasRealTransit && shared) installSteeredRides(planned, world, session, getStreets()?.city.residentScale ?? 1);
  const gatewayAliases = authored || !crowd ? undefined : installPopulationCohorts(project, world, session, getStreets, legacyOpening);
  const crowdIds = gatewayAliases && Object.keys(world.cohorts ?? {});
  const hasRoadTraffic = !authored && !worldOnly && installCityTraffic(
    project, world, session, behavior, getStreets()?.city.residentScale ?? 1, getStreets(), gatewayAliases, legacyOpening,
  );
  const comesLate = late && crowdIds;
  if (comesLate) {
    late.people = Object.values(world.cohorts ?? {}).reduce((sum, cohort) => sum + (cohort.count ?? 0), 0);
    late.open = (earliest) => {
      // If even the first whole minute and its two opening ticks are still ahead, use the day already prepared.
      const from = Math.ceil(earliest);
      if (crowdTicks(from, clock.minutesPerTick).shown > from) return undefined;
      return from ? finish(world, { ...session, crowdFrom: from }) : undefined;
    };
  }
  const files = comesLate ? finish(structuredClone(world), structuredClone(session)) : finish(world, session);
  return { ...files, "browser-agents.json": pretty({ version: 1, decisions }) };

  /** Opens the crowd's day and writes the session's world and settings. */
  function finish(world: LiveWorld, session: SessionSettings): Record<string, string> {
    if (crowdIds) openCrowdDay(world, session, crowdIds, tickMinutes(world.clock) * 60, legacyOpening);
    // Crowd streams take narrow passages in turns instead of meeting head on inside them.
    if (world.navigation) addNarrowPassages(world.navigation);
    finalizeGroupProfiles(world);
    if (world.navigation) {
      const paths = getStreets()?.city.streetPaths;
      const admitted = new Set(roadSections(world.navigation));
      const sections = [...(paths?.roads || []), ...(paths?.walkways || [])].filter(section => admitted.has(section.id));
      if (sections.length) session.roadLabels = Object.fromEntries(sections.map(section => [section.id, section.label]));
      // Who may use each corridor class the graph has. Simfile's navigation schema has no field for it yet, so it
      // rides in the session file; it depends on the layout and the behavior, never on the skin.
      const classes = navigationCorridorClasses(world.navigation);
      if (classes.length) session.corridors = resolvedCorridorTable(classes, behavior);
    }
    // Only people who decide for themselves use the walking build, and only in generated pedestrian worlds. Crowds,
    // traffic and external inputs rely on the city engine. Decide once at compile time so the worker, export and
    // headless run agree.
    if (steered && shared && hasPedestrian && !realTransit && !hasRoadTraffic && !world.cohorts && !session.flowDetail
      && !world.navigation?.flow_groups && !("external_inputs" in world)) session.steeredWalking = true;
    const roadsChanged = installRoadChanges(world, session, settings.roadChanges);
    const rebuildSource = path !== "Simfile" || worldOnly || civicChanged || installedStreetService || hasClearance || hasService || hasNavigation || hasPedestrian || hasRealTransit || hasResidentGoals || gatewayAliases || hasRoadTraffic || roadsChanged;
    const packaged = rebuildSource ? streetWorldPackage(world) : undefined;
    const outputSource = packaged ? packaged.source : addedPopulation && sourceWithPopulation(source, addedPopulation);
    const sidecarFiles = packaged ? prefixSidecarFiles(path, packaged.files) : {};
    return {
      ...(outputSource && { [path]: outputSource }),
      ...sidecarFiles,
      "live-session.json": pretty(session),
    };
  }
}
