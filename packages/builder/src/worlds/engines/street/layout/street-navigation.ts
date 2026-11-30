// @ts-nocheck
import { nativeRoadRange, serviceStations, streetClearancePath } from "../../../shared/layout/street-clearance-path.ts";
import { appendTransitNavigation } from "./street-transit-navigation.ts";
import { navigationGraph } from "./street-navigation-graph.ts";
import { appendWalkGraph } from "./street-walk-graph.ts";
import { walkingBindings } from "../../../shared/layout/street-walk-routes.ts";

// Folder imports may predate road edits. Adopt a binding only when the native
// course is identical to the one implied by the stored bays or signed bus line.
function sameCourse(rows, candidate) {
  return rows && candidate && rows.length === candidate.length &&
    rows.every((row, i) => row.length === candidate[i].length &&
      row.every((n, k) => Math.abs(n - candidate[i][k]) < .000001));
}

export function installStreetNavigation(world, session, getStreets, authored, addedService = false) {
  const existing = world.navigation;
  if (existing?.links?.some(([, , section]) => typeof section === "string" && section.startsWith("walk/"))) {
    const streets = addedService && getStreets();
    return streets ? appendTransitNavigation(world, session, streets) : false;
  }
  const streets = getStreets();
  const network = streets?.city.streetPaths;
  if (!network?.walkways?.length && !network?.roads?.length) return false;
  const { router, locate } = streets;
  const bindings = [];
  function attach(record, pathField, viaField, regenerate) {
    const rows = record[pathField];
    if (!rows || (!existing && record[viaField] !== undefined)) return;
    let range = nativeRoadRange(rows);
    if (!range) {
      const candidate = regenerate();
      if (sameCourse(rows, candidate)) range = nativeRoadRange(candidate);
    }
    if (range) bindings.push({ rows, range, bind: marks => { if (!existing) record[viaField] = marks; } });
  }
  for (const route of Object.values(world.routes || {})) {
    for (const [driver, clearance] of Object.entries(route.clearance || {})) {
      if (!clearance.body || clearance.blocked) continue;
      function parkedCourse(origin, destination) {
        const from = session.anchors?.[origin] || origin, to = session.anchors?.[destination] || destination;
        const bays = session.parking?.[clearance.body];
        const first = bays?.[from], last = bays?.[to];
        if (!first || !last) return;
        const leave = locate(from, driver), arrive = locate(to, driver);
        if (!leave.siteId || !arrive.siteId || leave.offstage || arrive.offstage) return;
        const trip = router(leave.siteId, arrive.siteId, route.mode, {
          vehicleId: clearance.body, fromParking: first, toParking: last,
        });
        return streetClearancePath(trip, !!leave.door, !!arrive.door);
      }
      attach(clearance, "path", "via", () => parkedCourse(route.from, route.to));
      attach(clearance, "reverse_path", "reverse_via", () => parkedCourse(route.to, route.from));
    }
  }
  let signedStops;
  for (const line of Object.values(world.services || {})) {
    if (line.mode !== "bus") continue;
    for (const [i, stop] of line.stops.entries()) {
      attach(stop, "path", "via", () => {
        signedStops ??= router.busLines.flatMap(local => local.stops.map((stop, index) => ({
          stop, next: local.stops[(index + 1) % local.stops.length].id,
        })));
        const nativeNext = line.stops[(i + 1) % line.stops.length].id;
        const match = signedStops.find(s => s.stop.id === stop.id && s.next === nativeNext);
        return match && serviceStations(match.stop.path);
      });
    }
  }
  const walks = walkingBindings(world, session, streets, authored, sameCourse);
  if (authored && !existing && !bindings.length && !walks.length) return false;
  const graph = navigationGraph(network, bindings);
  if (existing) {
    // An older Noopolis export can be extended only when its ordered driving
    // graph matches exactly. Custom native indices and closures keep their meaning.
    const unchanged = (a, b) => Array.isArray(a) && a.length === b.length &&
      a.every((row, i) => row.length === b[i].length && row.every((n, k) => n === b[i][k]));
    if (!unchanged(existing.nodes, graph.nodes) || !unchanged(existing.links, graph.links)) return false;
    appendWalkGraph(existing, network, walks);
    return existing.links.length > graph.links.length;
  }
  appendWalkGraph(graph, network, walks);
  if (!graph.links.length) return false;
  world.navigation = graph;
  return true;
}
