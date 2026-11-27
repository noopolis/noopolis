import { nativeRoadRange, serviceStations, streetClearancePath } from "./street-clearance-path.js";
import { navigationGraph } from "./street-navigation-graph.js";

// Folder imports may predate road edits. Adopt a binding only when the native
// course is identical to the one implied by the stored bays or signed bus line.
function sameCourse(rows, candidate) {
  return rows && candidate && rows.length === candidate.length &&
    rows.every((row, i) => row.length === candidate[i].length &&
      row.every((n, k) => Math.abs(n - candidate[i][k]) < .000001));
}

export function installStreetNavigation(world, session, getStreets, authored) {
  if (world.navigation !== undefined) return false;
  const streets = getStreets();
  if (!streets?.city.streetPaths?.roads?.length) return false;
  const { router, locate } = streets;
  const bindings = [];
  function attach(record, pathField, viaField, regenerate) {
    const rows = record[pathField];
    if (!rows || record[viaField] !== undefined) return;
    let range = nativeRoadRange(rows);
    if (!range) {
      const candidate = regenerate();
      if (sameCourse(rows, candidate)) range = nativeRoadRange(candidate);
    }
    if (range) bindings.push({ rows, range, bind: marks => { record[viaField] = marks; } });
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
  if (authored && !bindings.length) return false;
  const graph = navigationGraph(streets.city.streetPaths, bindings);
  if (!graph.links.length) return false;
  world.navigation = graph;
  return true;
}
