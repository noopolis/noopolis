import { parse, stringify } from "yaml";
import { simulationSource } from "./project-config.js";

const pretty = (value) => JSON.stringify(value, null, 2) + "\n";
const minutesOf = (time) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
};
const units = { ms: 0.001, s: 1, m: 60, h: 3600, d: 86400, w: 604800 };

function tickMinutes(clock) {
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h|d|w)$/.exec(clock.sim_per_tick || clock.tick);
  if (!match || !Number(match[1])) throw Error("World time per tick must be positive.");
  return Number(match[1]) * units[match[2]] / 60;
}

function placeFor(label, person, teams) {
  const match = (s) => s?.toLowerCase() === label.toLowerCase();
  const exact = teams.find((team) => match(team.id) || match(team.name));
  if (exact) return exact.id;
  const homes = teams.filter((team) => person.teamIds.includes(team.id) && team.groupType === "Household");
  return homes.length === 1 && (match("home") || person.story?.includes(" at " + label + " in ")) ? homes[0].id : null;
}

export function decisionChoices(action, chance) {
  return [
    ...(chance > 0 ? [{ weight: chance, action }] : []),
    ...(chance < 100 ? [{ weight: 100 - chance, action: { type: "wait" } }] : []),
  ];
}

function addRoutines(project, world, decisions, warnings) {
  const places = {};
  const presence = {};
  const routes = {};
  const groups = new Map(project.teams.map((g) => [g.id, g]));
  const people = [...project.people].sort((a, b) => a.id.localeCompare(b.id));
  const journeys = new Map();
  for (const person of people) {
    const trips = [];
    const ordered = [...(person.trips || [])].sort((a, b) => a.departure.localeCompare(b.departure));
    for (const trip of ordered) {
      const from = placeFor(trip.from, person, project.teams), to = placeFor(trip.to, person, project.teams);
      if (!from || !to) {
        warnings.push(person.name + ": map “" + (!from ? trip.from : trip.to) + "” to a group to show this trip.");
        continue;
      }
      if (from !== to) trips.push({ ...trip, from, to });
    }
    if (trips.length) journeys.set(person.id, trips);
    const start = trips[0]?.from || person.teamIds[0] || project.rootGroupId || project.id;
    presence[person.id] = start;
    places[start] = { label: groups.get(start)?.name || project.name };
  }
  if (journeys.size && !project.worldFiles?.Simfile) world.clock.sim_per_tick = "5m";
  const step = tickMinutes(world.clock);
  const earliest = [...journeys.values()].reduce((first, trips) => Math.min(first, minutesOf(trips[0].departure)), 1440);
  const startMinute = journeys.size ? Math.max(0, earliest - step * 2) : 0;
  if (journeys.size && !world.variables?.local_minute && !world.generators?.commute_clock) {
    world.variables ??= {};
    world.generators ??= {};
    world.variables.local_minute = { scope: "global", initial: startMinute, range: "0..1440" };
    world.generators.commute_clock = { kind: "deterministic", variable: "local_minute", set_eq: "mod(" + startMinute + " + t / 60, 1440)" };
  }
  const travel = new Map();
  const routeCounts = new Map(), moves = [];
  let end = 0, sequence = 0;
  for (const [id, trips] of journeys) {
    for (const trip of trips) {
      const duration = Math.max(1, Math.ceil(trip.minutes / step));
      const tick = Math.max(0, Math.ceil((minutesOf(trip.departure) - startMinute) / step));
      const key = "commute_" + ++sequence;
      const routeKey = [trip.from, trip.to, duration].join("/");
      const route = travel.get(routeKey) || key;
      travel.set(routeKey, route);
      places[trip.to] ??= { label: groups.get(trip.to)?.name || trip.to };
      const pair = trip.from + "/" + trip.to;
      if (!routes[route]) {
        routes[route] = { from: trip.from, to: trip.to, direction: "one_way", travel_ticks: duration };
        routeCounts.set(pair, (routeCounts.get(pair) || 0) + 1);
      }
      world.variables ??= {};
      world.rules ??= {};
      if (Object.hasOwn(world.variables, key) || Object.hasOwn(world.rules, key)) throw Error("The commute name " + key + " is already in use.");
      world.variables[key] = { scope: "global", range: "0..1", initial: 0, fed_by: id };
      const move = { action: "move", agent: id, to: trip.to };
      world.rules[key] = { fire: "once", when: { variable: key, above: 0.5 }, do: [move] };
      moves.push({ move, route, pair });
      decisions.push({ id: key, agent: id, tick, choices: decisionChoices({ type: "set", variable: key, value: 1 }, 100) });
      end = Math.max(end, tick + duration);
    }
  }
  for (const { move, route, pair } of moves) if (routeCounts.get(pair) > 1) move.route = route;
  Object.assign(world, { places, presence, routes });
  return { startMinute, ticks: Math.max(30, end + 4) };
}

export function liveSessionFiles(project, projectFiles) {
  const source = projectFiles.Simfile || simulationSource(project);
  const world = parse(source);
  const worldOnly = !project.people.length;
  const authored = Boolean(world.places || world.presence || world.routes);
  const path = worldOnly || (authored && projectFiles.Simfile) ? "Simfile" : "preview/Simfile";
  const warnings = [];
  const decisions = structuredClone(project.liveDecisions || []);
  let timing = { startMinute: 0, ticks: 30 };
  if (worldOnly) {
    if (Object.keys(world.presence || {}).length || Object.keys(world.world?.grants || {}).length || decisions.length)
      throw Error("Add the agents named in this simulation to start their session.");
    if (world.spawnfile && !["./Spawnfile", "Spawnfile", "."].includes(world.spawnfile)) throw Error("Open the linked Spawnfile to include its agents.");
    delete world.spawnfile;
  } else if (!authored) timing = addRoutines(project, world, decisions, warnings);
  if (path !== "Simfile") world.spawnfile = "../" + (world.spawnfile || "Spawnfile").replace(/^\.\//, "");
  const settings = project.liveSession || {};
  const ticks = settings.ticks ?? timing.ticks;
  if (!Number.isSafeInteger(ticks) || ticks < 1 || ticks > 100000) throw Error("Use a session length of 1 to 100,000 ticks.");
  const chance = settings.mode === "weighted" ? Number(settings.chance ?? 70) : 100;
  if (!Number.isFinite(chance) || chance < 0 || chance > 100) throw Error("Action chance must be between 0 and 100.");
  for (const decision of decisions) {
    if (decision.choices.length !== 1 || decision.choices[0].action.type === "wait") continue;
    decision.choices = decisionChoices(decision.choices[0].action, chance);
  }
  const session = { version: 1, world: path, ticks, startMinute: settings.startMinute ?? timing.startMinute, warnings };
  if (worldOnly) session.worldOnly = true;
  if (["cloud", "rain", "wet", "sun", "wind", "direction"].every(key => world.variables?.["weather_" + key]?.scope === "global"))
    session.capabilities = ["weather"];
  const groups = new Set([project.id, ...project.teams.map(team => team.id)]);
  const anchors = {}, unmapped = [];
  for (const [id, place] of Object.entries(world.places || {})) {
    const target = settings.anchors?.[id] || (groups.has(id) ? id : project.teams.find(t => t.name.toLowerCase() === place.label?.toLowerCase())?.id);
    if (target && groups.has(target.split("/")[0])) { if (target !== id) anchors[id] = target; }
    else { unmapped.push(id); warnings.push("Choose a scene location for " + (place.label || id) + " in Session settings."); }
  }
  if (Object.keys(anchors).length) session.anchors = anchors;
  if (unmapped.length) session.unmapped = unmapped;
  if (settings.checks?.length) session.checks = settings.checks;
  return {
    ...(path === "Simfile" && !worldOnly ? {} : { [path]: stringify(world, { lineWidth: 0 }) }),
    "browser-agents.json": pretty({ version: 1, decisions }),
    "live-session.json": pretty(session),
  };
}
