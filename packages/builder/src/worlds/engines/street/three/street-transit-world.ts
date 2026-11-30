// @ts-nocheck
import { authoredPublicServices, authoredStreetTraffic, authoredTransportBodies, effectivePublicTransport, readPublicTransport } from "@noopolis/model";
import { createStreetRouter } from "./street-paths.ts";
import { frontageObstacles, furnishStop, furnishTrack } from "./street-transit-furniture.ts";
import { busDispatches, defaultBusCount, railDispatches } from "../layout/street-transit-fleet.ts";

const rail = mode => mode === "train" || mode === "tram" || mode === "rail";
export const publicMode = mode => mode === "bus" || rail(mode);
const nameOf = mode => mode[0].toUpperCase() + mode.slice(1);

// Place furniture in the final world coordinates, after regional cities have
// been composed. Importing an authored timetable never creates another line.
export function furnishTransit(city, project) {
  const source = authoredPublicServices(project), selected = readPublicTransport(project);
  const scheme = effectivePublicTransport(project), network = city.streetPaths;
  const stops = new Map(), stations = new Map(), names = new Map(), physicalStops = new Map(), managed = new Set();
  const transit = city.transit = { stations, names, physicalStops, managed, explicit: !!selected, modes: new Set(),
    odometer: !selected || authoredStreetTraffic(project) };
  if (!network || (!network.stops.bus.length && !network.stops.rail.length)) return city;
  const scale = city.residentScale ?? 1, railAreas = new Map(), nativeBodies = authoredTransportBodies(project);
  const installed = selected ? { ...(authoredStreetTraffic(project) && { rail:{ mode:"train" } }), ...selected }
    : { ...(source === undefined && city.regions && { buses:{} }), ...scheme };
  const router = city.streetRouter = createStreetRouter(city);
  function place(id, mode, visits, terminal) {
    if (!visits.length) return;
    transit.modes.add(mode);
    const labels = new Map(), ids = new Map(), order = new Map();
    names.set(id, labels); physicalStops.set(id, ids);
    for (const visit of visits) {
      const physical = visit.physical;
      if (!order.has(physical.id)) order.set(physical.id,order.size+1);
      ids.set(visit.id,physical.id);
      const main = visit.id === terminal, code = mode + "/" + physical.id;
      const name = main ? nameOf(mode) + " station" : (mode === "bus" ? "Stop " : "Platform ") + order.get(physical.id);
      labels.set(visit.id, name);
      const old = stops.get(code);
      if (!old || main) stops.set(code,{ physical, id, mode, name, main, code });
      if (rail(mode)) railAreas.set(physical.ride,mode);
    }
  }
  const declarations = Object.entries(source || {});
  for (const [id, line] of declarations) {
    const mode = line.mode === "rail" ? "train" : line.mode;
    if (!publicMode(mode) || !Array.isArray(line.stops)) continue;
    const signed = network.stops[mode === "bus" ? "bus" : "rail"];
    transit.modes.add(mode); managed.add(mode);
    if (rail(mode)) transit.odometer = false;
    const visits = [];
    for (const visit of line.stops) {
      const at = visit.path?.[0];
      // Stop ids may be renamed or reversed. The actual Simfile body must
      // stop on the same street or track as the sign, within export precision.
      const physical = at && signed.find(s => s.ride.every((v,i) => Math.abs(v-at[i+1]) < .001));
      if (physical) visits.push({ id:visit.id, physical });
    }
    place(id,mode,visits,line.terminal);
  }
  for (const mode of [installed.rail?.mode, installed.buses && "bus"].filter(Boolean)) {
    if (declarations.some(([,line]) => mode === "bus" ? line.mode === mode : rail(line.mode))) continue;
    let routes = mode === "bus" ? router.busLines : router.railLines;
    if (mode === "bus" && selected?.buses) {
      const dispatches = busDispatches(routes,scale,nativeBodies);
      routes = new Set(dispatches.slice(0,installed.buses.count ?? defaultBusCount(routes,dispatches.length)).map(s => s.line));
    } else if (rail(mode) && selected?.rail) {
      const starts = railDispatches(routes,mode,scale,nativeBodies) || [];
      nativeBodies.push(...starts.map(entry => entry.body));
      routes = starts.map(entry => entry.line);
      transit.odometer = false;
    }
    for (const line of routes) {
      const visits = line.stops.map(stop => ({ id:stop.id, physical:{ ...stop, id:stop.physicalId || stop.id } }));
      place(line.id, mode, visits, (mode === "bus" ? selected?.buses : selected?.rail) && line.terminal);
      if (selected || mode === "bus") managed.add(mode);
    }
  }
  const occupied = frontageObstacles(city);
  for (const {physical,id,mode,name,main,code} of [...stops.values()].sort((a,b) => Number(b.main)-Number(a.main))) {
    const key = (main ? "@station/" : "@stop/") + code;
    const anchors = furnishStop(city.mesh,physical,mode,main,scale,key,occupied);
    if (anchors) {
      stations.set(key,{ ...anchors, name, mode, terminal:main, id:key, stop:physical.id, line:id });
      occupied.reserve(key);
    }
  }
  // A regional scene may have separate, disconnected track systems. Only a
  // corridor containing an installed platform receives rails and a track bed.
  const track = network.track, marked = new Set();
  for (const [point,mode] of railAreas) {
    const node = track.nodeAt(point);
    if (!node || marked.has(node)) continue;
    const component = new Set([node]), queue = [node];
    for (const at of queue) for (const next of at.out.keys()) {
      if (!component.has(next)) { component.add(next); queue.push(next); }
    }
    for (const at of component) marked.add(at);
    furnishTrack(city.mesh,track.edges.filter(e => component.has(track.nodeAt(e.from))),mode,scale);
  }
  return city;
}
