import { parse } from "yaml";
import { vehicleDeclarations } from "./live-fleet.js";
import { roadSections } from "./street-road-changes.js";
import { tickMinutes } from "./sim-time.js";

export function sessionInput(files) {
  const settings = JSON.parse(files["live-session.json"]);
  const world = files[settings.world];
  const manifests = Object.fromEntries(Object.entries(files).filter(([path]) => path === "browser-agents.json" || path === "Spawnfile" || path.endsWith("/Spawnfile")));
  const parsed = parse(world);
  if (settings.worldOnly && (parsed.spawnfile || manifests.Spawnfile || Object.keys(parsed.presence || {}).length))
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
  const publicVariables = Object.keys(parsed.variables || {}).filter(key => (parsed.variables[key].scope || "global") === "global");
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
    return stop ? [[id, { stop: stop.id, dwell: stop.dwell_ticks }]] : [];
  }));
  const nav = parsed.navigation;
  const pedestrianClearance = nav?.foot_spacing && {
    minimum: Object.values(nav.foot_clearance || {}).reduce((min, size) => Math.min(min, size), nav.foot_spacing),
    starts: Object.fromEntries(Object.entries(nav.foot_starts || {}).map(([id, node]) => [id, nav.nodes[node]])),
  };
  return { settings, world, manifests, seed: parsed.clock.seed, organizationRoot, publicVariables, places: parsed.places || {},
    ...(pedestrianClearance && { physicalWalk: true, pedestrianClearance }),
    ...(parsed.navigation && { roadSections: roadSections(parsed.navigation), roadChanges: parsed.navigation.changes ?? [] }),
    ...(bodySizes && { bodySizes }),
    ...(Object.keys(transitStops).length > 0 && { transitStops, minutesPerTick: tickMinutes(parsed.clock) }),
    ...(Object.keys(terminals).length > 0 && { terminals }),
    privateVehicles: vehicleDeclarations(parsed) };
}
