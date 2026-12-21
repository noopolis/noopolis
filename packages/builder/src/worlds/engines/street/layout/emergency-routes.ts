// A shift follows the same directed streets, turn radii and lane offsets as the city's cars.
// A cropped district can end before a hospital. Use its nearest reachable approach in that case.
import { cityMapFiles } from "#city-maps";
import { StreetGraph, type Point2, type Point3 } from "../../../shared/layout/index.ts";
import { croppedMapInfo } from "./city-map-crop.ts";
import { WAY_ONEWAY, WAY_TUNNEL } from "./city-map-format.ts";
import { buildCityRoadTrafficPlan } from "./city-map-traffic.ts";
import { wayHalfWidth } from "./city-map-way-width.ts";
import type { CityMap } from "./city-map-data.ts";
import { cityById } from "./city-registry.ts";
import { mainRoadComponent } from "./city-traffic-clearance.ts";
import { cityDriveSide, cityRoadNorms } from "./city-traffic-config.ts";
import { buildSmoothedLaneCurve, roadLaneOffset, type SmoothedLaneCurve } from "./street-road-curves.ts";
import type { SessionTrafficInput } from "./street-traffic-placement.ts";
import type { RoadSignalTiming, RouteSignalStop } from "./street-signal-queue.ts";

const cities: Record<string, string> = {
  amsterdam: "amsterdam", "amsterdam-ndsm": "amsterdam", berlin: "berlin", "berlin-zehlendorf": "berlin",
  "buenos-aires": "buenos-aires", "buenos-aires-almagro": "buenos-aires",
  doral: "doral", evian: "evian", florence: "florence", "new-york": "new-york", paris: "paris", tokyo: "tokyo",
};

// Named buildings come first. The map bake omits many POIs and names. For those districts use
// the street approaches to the following facilities in the city's geographic projection.
const approaches: Record<string, [hospital: Point2, police: Point2]> = {
  amsterdam: [[52.371,4.88939],[52.37645,4.89437]], // OLVG Spuistraat, Nieuwezijds Voorburgwal
  "amsterdam-ndsm": [[52.404,4.918],[52.394,4.923]], // BovenIJ, team Boven IJ
  berlin: [[52.525,13.376],[52.521,13.413]], // Charité Mitte, Wache Alexanderplatz
  "berlin-zehlendorf": [[52.428,13.208],[52.434,13.258]], // Hubertus, Abschnitt 43
  "buenos-aires": [[-34.606,-58.428],[-34.604406,-58.415665]], // Hospital Italiano, Comisaría Vecinal 5A
  doral: [[25.811,-80.345],[25.821,-80.367]], // Jackson West, NW 97th Avenue
  florence: [[43.7732,11.2605],[43.7808,11.259]], // Santa Maria Nuova, Questura Via Zara
  "new-york": [[40.742,-73.975],[40.753,-73.994]], // Bellevue, Midtown South
  paris: [[48.855,2.349],[48.854,2.346]], // Hôtel-Dieu, Préfecture de Police
  tokyo: [[35.699,139.761],[35.675,139.76]], // Nihon University Hospital, Marunouchi
  evian: [[46.396,6.586],[46.399,6.58]], // Hôpital, Gendarmerie
};

const hospital = /^(hospital italiano de buenos aires|sanatorio |hôpital |charité campus-klinik|evangelisches krankenhaus|santa maria nuova|la clinique de l'alma)|病院$/i;
const station = /^(comisar[ií]a|politi[e]bureau|polizei|commissariat de police|préfecture de police|police nationale|gendarmerie nationale|questura|new york police department)|警察署/i;

export interface PatrolRoute {
  model: string;
  curve: SmoothedLaneCurve;
  start: number;
  length: number;
  signals: RouteSignalStop[];
  timing: readonly RoadSignalTiming[];
  open?: true;
}

const OFF_MAP_MARGIN = 2.5;
const MIN_THROUGH_LENGTH = 40;

function distToSegment(p: Point2, a: Point2, b: Point2): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-12) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / lenSq));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dz));
}

function boundaryEdge(p: Point2, ring: readonly Point2[]): number {
  let best = Infinity, edge = -1;
  for (let i = 0; i < ring.length; i++) {
    const d = distToSegment(p, ring[i]!, ring[(i + 1) % ring.length]!);
    if (d < best) { best = d; edge = i; }
  }
  return best < 0.35 ? edge : -1;
}

// Open outside-to-outside passes along real directed streets for the cropped Almagro pilot.
function almagroThroughRoutes(map: CityMap, scale: number, outline: readonly Point2[]): PatrolRoute[] {
  const nodeMap = new Map<string, Point3>();
  const nodeOf = (p: Point2): Point3 => {
    const key = `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
    let node = nodeMap.get(key);
    if (!node) nodeMap.set(key, node = [p[0], 0, p[1]]);
    return node;
  };
  const graph = new StreetGraph(true);
  const inDeg = new Map<Point3, number>(), outDeg = new Map<Point3, number>();
  for (const way of map.ways) {
    if ((way.kind !== "main" && way.kind !== "street") || (way.flags & WAY_TUNNEL)) continue;
    const oneway = Boolean(way.flags & WAY_ONEWAY);
    const half = wayHalfWidth(way);
    const lanes = way.lanes ?? (way.kind === "main" ? 2 : 1);
    const offset = roadLaneOffset(half, lanes, oneway, scale);
    for (let i = 1; i < way.points.length; i++) {
      const a = nodeOf(way.points[i - 1]!), b = nodeOf(way.points[i]!);
      if (a === b) continue;
      graph.link(a, b, "road", String(offset));
      outDeg.set(a, (outDeg.get(a) ?? 0) + 1);
      inDeg.set(b, (inDeg.get(b) ?? 0) + 1);
      if (!oneway) {
        graph.link(b, a, "road", String(offset));
        outDeg.set(b, (outDeg.get(b) ?? 0) + 1);
        inDeg.set(a, (inDeg.get(a) ?? 0) + 1);
      }
    }
  }
  const entries: { pt: Point3; edge: number }[] = [], exits: { pt: Point3; edge: number }[] = [];
  for (const pt of nodeMap.values()) {
    const edge = boundaryEdge([pt[0], pt[2]], outline);
    if (edge < 0) continue;
    if ((outDeg.get(pt) ?? 0) > 0) entries.push({ pt, edge });
    if ((inDeg.get(pt) ?? 0) > 0) exits.push({ pt, edge });
  }
  const norms = cityRoadNorms(map.city), side = cityDriveSide(map.city);
  const routes: PatrolRoute[] = [];
  for (const entry of entries) {
    const paths = graph.paths(entry.pt);
    for (const exit of exits) {
      if (entry.edge === exit.edge) continue;
      const legs = paths.to(exit.pt);
      if (!legs || legs.length < 2) continue;
      const first = legs[0]!, last = legs.at(-1)!;
      const fdx = first.to[0] - first.from[0], fdz = first.to[2] - first.from[2], fl = Math.hypot(fdx, fdz);
      const ldx = last.to[0] - last.from[0], ldz = last.to[2] - last.from[2], ll = Math.hypot(ldx, ldz);
      if (fl < 1e-4 || ll < 1e-4) continue;
      const extStart: Point2 = [first.from[0] - (fdx / fl) * OFF_MAP_MARGIN, first.from[2] - (fdz / fl) * OFF_MAP_MARGIN];
      const extEnd: Point2 = [last.to[0] + (ldx / ll) * OFF_MAP_MARGIN, last.to[2] + (ldz / ll) * OFF_MAP_MARGIN];
      const coords: Point2[] = [
        extStart,
        ...legs.map((edge): Point2 => [edge.from[0], edge.from[2]]),
        [last.to[0], last.to[2]],
        extEnd,
      ];
      const offsets = [Number(first.section), ...legs.map(edge => Number(edge.section)), Number(last.section)];
      const curve = buildSmoothedLaneCurve(coords, offsets, side, norms.kerbRadiusU, norms.mergeTaperRatio);
      if (!curve || curve.length < MIN_THROUGH_LENGTH) continue;
      routes.push({ model: "buenos-aires-ambulance", curve, start: 0, length: curve.length, signals: [], timing: [], open: true });
    }
  }
  return routes;
}

function roads(map: CityMap, input: SessionTrafficInput | undefined, scale: number) {
  const road = input?.road;
  if (road?.links) {
    const coords = road.nodes.split(",").map(Number), links = road.links.split(",").map(Number);
    const offsets = road.offsets?.split(",").map(Number);
    return {
      nodes: Array.from({ length: coords.length/2 }, (_,i): Point3 => [coords[2*i]!,0,coords[2*i+1]!]),
      links: Array.from({ length: links.length/2 }, (_,i) => ({
        from: links[2*i]!, to: links[2*i+1]!, offset: offsets?.[i] ?? .56*scale,
      })),
      timing: input?.signals ?? [], lights: road.signalNodes ?? {},
    };
  }
  // Home-only scenes can have no live traffic table. Use the already loaded map's road bake.
  const bake = !croppedMapInfo(map) && cityMapFiles(map.city)?.traffic;
  const baked = bake || buildCityRoadTrafficPlan(map,cityById(map.city),undefined,[],undefined,scale);
  if (!baked) return null;
  return {
    nodes: baked.nodes.map(({at}): Point3 => [at[0]!,0,at[2]!]),
    links: baked.links.map(link => ({ ...link, offset: roadLaneOffset(link.half ?? 1.05,link.lanes,link.oneway,scale) })),
    timing: baked.signals, lights: Object.fromEntries(baked.signals.map((s,i) => [s.node,i])),
  };
}

export function emergencyRoutes(map: CityMap, input: SessionTrafficInput | undefined, scale: number): PatrolRoute[] {
  const fleet = cities[map.city];
  if (!fleet) return [];
  const crop = map.city === "buenos-aires-almagro" ? croppedMapInfo(map) : undefined;
  if (crop) return almagroThroughRoutes(map, scale, crop.outline);
  const network = roads(map,input,scale);
  if (!network) return [];
  const { nodes, links, timing } = network;
  const lights: Readonly<Record<number,number>> = network.lights;
  const connected = [...mainRoadComponent(links,nodes.length)].filter(i => nodes[i]);
  if (connected.length < 3) return [];
  const graph = new StreetGraph(true), indices = new Map(nodes.map((p,i) => [p,i]));
  for (const {from,to,offset} of links) graph.link(nodes[from]!,nodes[to]!,"road",String(offset));
  const nearest = ([x,z]: Point2) => {
    let best = Infinity, at = connected[0]!;
    for (const i of connected) {
      const p = nodes[i]!, d = (p[0]-x)**2+(p[2]-z)**2;
      if (d < best) { best = d; at = i; }
    }
    return nodes[at]!;
  };
  const projection = cityById(map.city).projection;
  const fallback = approaches[map.city] ?? approaches[fleet]!;
  const anchors = [hospital,station].map((pattern,i) => {
    const places = map.buildings.filter(b => !b.hidden && b.name && pattern.test(b.name)).map(b => nearest(b.centre));
    return [...new Set([...places,nearest(projection.point(fallback[i]!))])];
  });
  const norms = cityRoadNorms(map.city), side = cityDriveSide(map.city);
  const routes: PatrolRoute[] = [];
  const searches = new Map<Point3, ReturnType<StreetGraph["paths"]>>();
  for (let i=0; i<5; i++) {
    const medical = i%2===0;
    const home = anchors[medical ? 0 : 1]!, away = anchors[medical ? 1 : 0]!;
    const start = home[Math.floor(i/2)%home.length]!, end = away[i%away.length]!;
    const beat = nodes[connected[Math.floor(((i+.5)*.618%1)*connected.length)]!]!;
    const via = i===0 ? nearest([0,0]) : beat;
    const stops = [start,via,end,beat,start];
    const legs = stops.slice(1).flatMap((point, j) => {
      const from = stops[j]!;
      let paths = searches.get(from);
      if (!paths) searches.set(from, paths = graph.paths(from));
      return paths.to(point) ?? [];
    });
    if (legs.length < 2) continue;
    // Pad the lap by one edge either side so the join includes the same rounded corner twice.
    const wrap = [legs.at(-1)!,...legs,legs[0]!];
    const coords = [...wrap.map(e => e.from),wrap.at(-1)!.to].map(([x,,z]): Point2 => [x,z]);
    const curve = buildSmoothedLaneCurve(coords,wrap.map(e => Number(e.section)),side,norms.kerbRadiusU,norms.mergeTaperRatio);
    if (!curve) continue;
    const begin = curve.nodeDist[1]!, length = curve.nodeDist[legs.length+1]!-begin;
    if (length < 10) continue;
    const signals: RouteSignalStop[] = [];
    for (let j=0; j<legs.length; j++) {
      const signalIdx = lights[indices.get(legs[j]!.from)!];
      if (signalIdx !== undefined && timing[signalIdx]) signals.push({ dist: curve.nodeDist[j+1]!-begin, signalIdx });
    }
    routes.push({ model: fleet+(medical ? "-ambulance" : "-police"), curve, start: begin, length, signals, timing });
  }
  return routes;
}
