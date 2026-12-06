import { nativeRoadRange, serviceStations, streetClearancePath } from "../../../shared/layout/street-clearance-path.ts";
import { tripIndoorFractions } from "../../../shared/layout/vertical-links.ts";
import { appendTransitNavigation } from "./street-transit-navigation.ts";
import type { NavigationWorld, StreetsHandle } from "./street-transit-navigation.ts";
import { navigationGraph } from "./street-navigation-graph.ts";
import type { CourseRows, NavigationBinding } from "./street-navigation-graph.ts";
import { appendWalkGraph } from "./street-walk-graph.ts";
import type { SampledPath } from "../../../shared/layout/street-paths-graph.ts";
import type { WalkBinding } from "./street-walk-graph.ts";
import type { WalkSession } from "../../../shared/layout/street-walk-routes.ts";
import { walkingBindings } from "../../../shared/layout/street-walk-routes.ts";

interface TransitLine { stops: { id: string; path: SampledPath }[] }

export interface NavigationSession extends WalkSession {
  [key: string]: unknown;
}

export interface NavigationStreets extends StreetsHandle {
  router: StreetsHandle["router"] & { busLines: TransitLine[] };
}


// Folder imports may predate road edits. Adopt a binding only when the native
// course is identical to the one implied by the stored bays or signed bus line.
function sameCourse(rows?: CourseRows | null, candidate?: CourseRows | null): boolean {
  return !!rows && !!candidate && rows.length === candidate.length &&
    rows.every((row, i) => row.length === candidate[i]!.length &&
      row.every((n, k) => Math.abs(n - candidate[i]![k]!) < .000001));
}

export function installStreetNavigation(world: NavigationWorld, session: NavigationSession, getStreets: () => NavigationStreets | undefined, authored?: boolean, addedService = false): boolean {
  const existing = world.navigation;
  if (existing?.links?.some(([, , section]) => typeof section === "string" && section.startsWith("walk/"))) {
    const streets = addedService && getStreets();
    return streets ? appendTransitNavigation(world, session, streets) : false;
  }
  const streets = getStreets();
  const network = streets?.city.streetPaths;
  if (!streets || (!network?.walkways?.length && !network?.roads?.length)) return false;
  const { router, locate } = streets;
  const streetScale = streets.city.residentScale ?? 1;
  const bindings: NavigationBinding[] = [], cycles: NavigationBinding[] = [], buses: NavigationBinding[] = [];
  // A clearance or a bus stop: any record that keeps a course under pathField and its marks under viaField.
  function attach(record: object, pathField: string, viaField: string, regenerate: () => CourseRows | null | undefined, target = bindings) {
    const rows = Reflect.get(record, pathField) as CourseRows | undefined;
    if (!rows || (!existing && Reflect.get(record, viaField) !== undefined)) return;
    let range = nativeRoadRange(rows);
    if (!range) {
      const candidate = regenerate();
      if (sameCourse(rows, candidate)) range = nativeRoadRange(candidate!);
    }
    if (range) target.push({ rows, range, bind: marks => { if (!existing) Reflect.set(record, viaField, marks); } });
  }
  for (const route of Object.values(world.routes || {})) {
    for (const [driver, clearance] of Object.entries(route.clearance || {})) {
      if (!clearance.body || clearance.blocked) continue;
      function parkedCourse(origin: string, destination: string) {
        const from = session.anchors?.[origin] || origin, to = session.anchors?.[destination] || destination;
        const bays = session.parking?.[clearance.body!];
        const first = bays?.[from], last = bays?.[to];
        if (!first || !last) return;
        const leave = locate(from, driver), arrive = locate(to, driver);
        if (!leave?.siteId || !arrive?.siteId || leave.offstage || arrive.offstage) return;
        const trip = router(leave.siteId, arrive.siteId, route.mode, {
          vehicleId: clearance.body!, fromParking: first, toParking: last,
        });
        const { lead, tail, hasLift } = trip
          ? tripIndoorFractions(trip.length, route.mode, streetScale, leave, arrive)
          : { lead: 0, tail: 0, hasLift: false };
        return streetClearancePath(trip, hasLift ? lead : !!leave.door, hasLift ? tail : !!arrive.door, route.mode?.toLowerCase() === "bicycle");
      }
      const target = network.bike && route.mode?.toLowerCase() === "bicycle" ? cycles : bindings;
      attach(clearance, "path", "via", () => parkedCourse(route.from, route.to), target);
      attach(clearance, "reverse_path", "reverse_via", () => parkedCourse(route.to, route.from), target);
    }
  }
  let signedStops: { stop: { id: string; path: SampledPath }; next: string }[] | undefined;
  for (const line of Object.values(world.services || {})) {
    if (line.mode !== "bus") continue;
    for (const [i, stop] of line.stops.entries()) {
      attach(stop, "path", "via", () => {
        signedStops ??= router.busLines.flatMap(local => local.stops.map((stop, index) => ({
          stop, next: local.stops[(index + 1) % local.stops.length]!.id,
        })));
        const nativeNext = line.stops[(i + 1) % line.stops.length]!.id;
        const match = signedStops.find(s => s.stop.id === stop.id && s.next === nativeNext);
        return match && serviceStations(match.stop.path);
      }, network.bike ? buses : bindings);
    }
  }
  const walks: WalkBinding[] = walkingBindings(world, session, streets, authored, sameCourse);
  if (authored && !existing && !bindings.length && !cycles.length && !buses.length && !walks.length) return false;
  const graph = navigationGraph(network, bindings);
  // Native links have no mode column. Distinct node ranges keep a closure
  // from sending a car onto the fietspad or a bus onto a private quay.
  for (const [road, group] of [[network.bike, cycles], [network.road, buses]] as const) {
    if (!road || !group.length) continue;
    const offset = graph.nodes.length;
    const component = navigationGraph({ road }, group.map(binding => ({
      ...binding, bind: marks => binding.bind(marks.map(([time, id]) => [time, offset + id])),
    })), false);
    graph.nodes.push(...component.nodes);
    for (const [a, b, section] of component.links)
      graph.links.push(section ? [a + offset, b + offset, section] : [a + offset, b + offset]);
  }
  if (existing) {
    // An older Noopolis export can be extended only when its ordered driving
    // graph matches exactly. Custom native indices and closures keep their meaning.
    const unchanged = (a: unknown, b: readonly (readonly unknown[])[]) => Array.isArray(a) && a.length === b.length &&
      a.every((row: unknown[], i) => row.length === b[i]!.length && row.every((n, k) => n === b[i]![k]));
    if (!unchanged(existing.nodes, graph.nodes) || !unchanged(existing.links, graph.links)) return false;
    appendWalkGraph(existing, network, walks);
    return existing.links.length > graph.links.length;
  }
  appendWalkGraph(graph, network, walks);
  if (!graph.links.length) return false;
  world.navigation = graph;
  return true;
}
