// A real city's scene (docs/cities.md): a world on the real map, Amsterdam's old centre the first. Each place takes a real building (or square or
// garden), its door opens on the nearest mapped way, and people walk, cycle, drive and ride on the real streets. The
// layout (city-map-layout.ts) works out where; this draws it.
import { authoredPublicServices } from "@noopolis/model";
import type { Society } from "@noopolis/model";
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { citySolids, type PlaceFrame, type SolidSpan } from "../../../shared/layout/index.ts";
import { cityMapLayout } from "./city-map-layout.ts";
import { isOldStopsProject } from "./city-stop-real.ts";
import { homeSite } from "./city-map-home-shape.ts";
import { withBuildingFinishes } from "./ancient-finishes.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { GROUND_Y, PEOPLE_SCALE, RESIDENT_SCALE, WALK_Y } from "./city-map-levels.ts";
import { groundSurfaceY } from "./city-ground-level.ts";
import { pompeiiHouse, servicePlace } from "./pompeii-house-plan.ts";
import { forumPoint } from "./pompeii-forum-frame.ts";
import { drawAncientDoor, drawDoor, drawOpenGround, drawPlaceBuilding } from "./city-map-places.ts";
import { drawDiaStorefront, isDiaStorefront } from "./dia-storefront.ts";
import { boxOf, hull, innerBox, ringArea, ringCentre } from "./city-map-plane.ts";
import { findCityById } from "./city-registry.ts";
import { WAY_TUNNEL } from "./city-map-format.ts";
import { DRIVABLE_WAYS, wayHalfWidth } from "./city-map-way-width.ts";
import { withPlainColumns } from "./ancient-column-style.ts";
import { passingTrainsInSteps } from "./city-map-trains.ts";
import type { DistrictFootprint } from "./street-district-footprints.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { StreetBounds, StreetBuilding, StreetDistrict, StreetScene, StreetSite } from "./street-scene.ts";
import { furnishTransitInSteps } from "./street-transit-world.ts";

export function cityMapScene(project: Society, furniture = true, includeDistricts = furniture, dressing?: StreetDressing, buildMesh = true, oldStops = isOldStopsProject(project.id)): StreetScene {
  return finishSteps(cityMapSceneInSteps(project, furniture, includeDistricts, dressing, buildMesh, oldStops));
}

/** The opening city's ground, canals and coarse roofs. Uses the same frame as the street view. */
export function cityOpeningGeometry(project: Society) {
  const scene = cityMapScene(project, false, false, undefined, false), { map } = cityMapLayout(project);
  const frame = scene.frame ?? scene.bounds;
  const [left, right, near, far] = frame;
  const pad = Math.max(right - left, far - near) * 0.36;
  const nearFrame = ([l, r, n, f]: StreetBounds): boolean =>
    l <= right + pad && r >= left - pad && n <= far + pad && f >= near - pad;
  const roofs = map.buildings.filter((b) => !b.hidden && !b.outline && nearFrame(b.box))
    .map((b) => ({ roof: b, area: (b.box[1] - b.box[0]) * (b.box[3] - b.box[2]) }))
    .sort((a, b) => b.area - a.area).slice(0, 900).map(({ roof }) => roof);
  const water = map.water.flatMap(([ring]) => ring && ringArea(ring) > 8 && nearFrame(boxOf(ring)) ? [ring] : []);
  return { frame, height: scene.height, land: map.outline, water, roofs };
}

// The same scene in steps of a few places each, then the districts, then the transit furniture.
export function* cityMapSceneInSteps(project: Society, furniture = true, includeDistricts = furniture, dressing?: StreetDressing, buildMesh = true, oldStops = isOldStopsProject(project.id)):
  WorkSteps<StreetScene> {
  const { map, districts, sites, placed, streetPaths, skip, landmarks, realStops, legacyStops } = cityMapLayout(project, oldStops);
  const ancientCity = findCityById(map.city)?.definition.era === "ancient";
  const mesh = citySolids(), buildings = new Map<string, StreetBuilding>(), siteOf = new Map<string, StreetSite>();
  const culledSpans: SolidSpan[] = [];
  const interiors = new Map<string, number>(), monuments = new Map<string, { index: number; first: number }>();
  const memberships = new Map<string, StreetSite[]>();
  for (const [index, { site, flats = [], centre, face, entrance, stay, rest = [], plan, footprint, finish }] of placed.entries()) {
    if (index % PLACES_PER_STEP === PLACES_PER_STEP - 1) yield;
    const { place, ring } = site;
    const first = mesh.vertexCount;
    const faceStart = mesh.faces.length;
    const baseLift = map.hasTerrain && site.building ? site.building.base : 0;
    const shellBase = .34 + baseLift;
    let top = 1.2 + baseLift, noRoofName = ancientCity, inLandmark = false;
    if (site.building) {
      const landmark = mapLandmark(map, site.building);
      const diaFront = !landmark && isDiaStorefront(map.city, place);
      if (landmark) {
        inLandmark = true;
        if (buildMesh) {
          yield;
          mesh.tag(place.id);
          const building = site.building;
          top = withBuildingFinishes(mesh, map.city, building,
            () => withPlainColumns(() => landmark.draw(mesh, map, building, place.kind === "house" ? place.id : undefined)));
        } else top = Math.max(top, GROUND_Y + site.building.top);
        noRoofName = ancientCity || !!landmark.noRoofName;
      } else if (buildMesh) top = drawPlaceBuilding(mesh, map, site.building, place.id, footprint?.levels, face.at, place.kind === "house", diaFront ? face.normal : undefined);
      else top = Math.max(top, GROUND_Y + site.building.top);
      if (!landmark && !diaFront && place.kind !== "house" && (site.building.use === "church" || site.building.use === "civic")) monuments.set(place.id, { index: site.building.index, first });
      const house = map.city === "pompeii" ? pompeiiHouse(site.building) : undefined;
      const drewDia = diaFront && buildMesh && drawDiaStorefront(mesh, map, site.building, footprint?.levels, face.at, face.normal);
      if (house && (!landmark || house.special === "faun" || house.special === "placidus" || house.special === "modestus" || house.id === "r1-i6-p7")) {
        interiors.set(place.id, site.building.index);
      } else if (buildMesh && map.city === "pompeii") { if (!landmark) drawAncientDoor(mesh, face.at, face.normal, .31 + baseLift); }
      else if (buildMesh && !landmark?.noDoor && !drewDia) drawDoor(mesh, face.at, face.normal, .31 + baseLift);
    } else if (buildMesh) drawOpenGround(mesh, ring, place.id, site.cover?.kind === "garden" ? "#93bd7f" : "#c2b8a4", map);
    const [width, depth] = innerBox(ring, stay ?? centre);
    const at = stay ?? centre;
    const service = servicePlace(map.city,site.building,place.id);
    const staffStop = service && site.building ? pompeiiHouse(site.building)?.place?.staff : undefined;
    const stayY = service ? shellBase + service.sill : stay && map.hasTerrain ? groundSurfaceY(map, stay[0], stay[1]) : WALK_Y;
    const serviceStops = service && staffStop
      ? { stand: [service.stand[0], stayY, service.stand[1]] as Point3, staff: [staffStop[0], stayY, staffStop[1]] as Point3 }
      : undefined;
    // A park in a house occupies its courtyard, the same ring used for its resting places.
    const openRing = place.kind === "park" && (!site.building || !ancientCity)
      ? (place.id === "forum-pompeii"
        // Open travertine civic piazza between Capitolium steps (v = -16) and south forecourt/pedestals (v = 28..66.5).
        ? [forumPoint(-14.5, -16), forumPoint(9.5, -16), forumPoint(9.5, 28), forumPoint(-14.5, 28)]
        : site.building ? site.building.rings[1] : ring)
      : undefined;
    const building: StreetBuilding = {
      id: place.id, name: place.name, kind: place.kind, use: place.use, members: place.members,
      plan: footprint ? { ...plan, get floors() { return footprint.floors(); } } : plan, ...(footprint && { frame: footprint.frame, planning: footprint.planning }),
      district: place.district, x: at[0], z: at[1], side: 1, ...(place.group && { group: place.group }),
      ...(place.cityArchitecture && { cityArchitecture: place.cityArchitecture }), childSkin: place.childSkin ?? null,
      shell: { width, depth, base: shellBase, height: Math.max(1, top - shellBase), first, end: mesh.vertexCount },
      entrance, anchor: (inLandmark && footprint && floorAnchor(footprint.frame, at)) || [at[0], top + .4, at[1]], unitSites: [],
      ...(finish && { finish }), ...(inLandmark && noRoofName && { unlettered: true }),
      ...(serviceStops && { serviceStops }),
      ...(openRing && { openRing }),
      ...(stay && { stay: [stay[0], stayY, stay[1]] as Point3, rest, parkPaths: rest.map((at): [Point3, Point3] => [[stay[0], stayY, stay[1]], at]) }),
    };
    if (buildMesh && site.building && !noRoofName) dressing?.roofName(mesh, building);
    building.shell.end = mesh.vertexCount;
    if (building.shell.end > first) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let fi = faceStart; fi < mesh.faces.length; fi++) {
        for (const pt of mesh.faces[fi]!.points) {
          const px = pt[0] ?? 0, py = pt[1] ?? 0, pz = pt[2] ?? 0;
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
          if (pz < minZ) minZ = pz;
          if (pz > maxZ) maxZ = pz;
        }
      }
      if (minX <= maxX) {
        const pad = 0.25;
        culledSpans.push({
          box: [minX - pad, maxX + pad, minZ - pad, maxZ + pad],
          floor: minY - pad, ceiling: maxY + pad, first, end: building.shell.end,
          ...(!site.building && map.hasTerrain && { hidden: true }),
          ...(place.district && { district: place.district }), ...(site.building && mapLandmark(map, site.building)?.seenFar && { skyline: true }),
        });
      }
    }
    // A household up the stair, a landmark's included, lives on its flat's floor (the home's guest floor); every other
    // site starts on the ground.
    const streetSite: StreetSite = { ...building, building, floor: (!inLandmark || homeSite(place)) && footprint?.frame.guestFloor || 0 };
    building.unitSites = [streetSite];
    for (const { place: unit, floor } of flats) {
      building.unitSites.push({ ...streetSite, id: unit.id, name: unit.name, ...(unit.group && { group: unit.group }), members: unit.members, floor });
    }
    if (flats.length) {
      building.use = "apartments";
      building.members = building.unitSites.flatMap(unit => unit.members);
    }
    buildings.set(place.id, building);
    for (const unit of building.unitSites) {
      siteOf.set(unit.id, unit);
      for (const person of unit.members) memberships.set(person.id, [...memberships.get(person.id) ?? [], unit]);
    }
  }
  if (culledSpans.length) mesh.culledSpans = culledSpans;

  yield;
  const streetDistricts = new Map<string, StreetDistrict>(), footprints = new Map<string, DistrictFootprint>();
  for (const [id, district] of districts) {
    const own = [...sites.values()].filter((site) => site.place.district === id);
    if (!own.length) continue;
    const loop = grown(hull(own.flatMap((site) => site.ring)), 10);
    const [l, r, n, f] = loop.reduce(([a, b, c, d], [x, z]) => [Math.min(a, x), Math.max(b, x), Math.min(c, z), Math.max(d, z)],
      [Infinity, -Infinity, Infinity, -Infinity]);
    const bounds: StreetBounds = [l, r, n, f];
    streetDistricts.set(id, { id, name: district.name, bounds, places: own.flatMap(site => buildings.get(site.place.id)?.unitSites ?? []) });
    const anchor = ringCentre(loop);
    const [cl = l, cr = r, cn = n, cf = f] = map.core ?? [], late = !!map.core && (l < cl || r > cr || n < cn || f > cf);
    footprints.set(id, { id, name: district.name, loops: [loop], bounds, labelBounds: bounds, anchor, ...(late && { late }),
      groundY: .3 + (map.hasTerrain ? map.groundOffset(anchor[0], anchor[1]) + 0.1 : 0),
      roofY: Math.max(...own.map((site) => buildings.get(site.place.id)?.anchor[1] ?? 1)) });
  }

  yield;
  const scenery = buildMesh ? (yield* passingTrainsInSteps(map)) : [];
  yield;
  // Standalone organizations, teams and small focused presets frame their building(s) on their real street with neighbours.
  // Full real-map city societies frame their densest urban core so buildings fill the opening view instead of shrinking to an island.
  const localFrame: StreetBounds | undefined =
    !project.mapArea?.crop && placed.length > 0
      ? (project.projectType === "organization" || project.projectType === "team" || placed.length <= 4
        ? neighbourhoodFrame(placed, map.bounds)
        : cityCoreFrame(placed, map.bounds))
      : undefined;
  const city: StreetScene = {
    id: project.id, mesh, bounds: map.bounds, ...(map.core && { weatherBounds: map.core }), ...(localFrame && { frame: localFrame }), height: 12, attribution: map.attribution, scenery, landmarks, residentScale: RESIDENT_SCALE, bodyScale: PEOPLE_SCALE, buildings, places: siteOf, memberships,
    districts: streetDistricts, streetPaths, carriageways: map.ways.filter((way) => DRIVABLE_WAYS.has(way.kind) && !(way.flags & WAY_TUNNEL) && way.points.length > 1).map((way) => ({
      points: way.points.map((p) => [p[0], 0, p[1]]), halfWidth: wayHalfWidth(way),
    })), bleachers: map.buildings.flatMap((b) => mapLandmark(map, b)?.seats?.(b) ?? []), mapCity: map.city, ...(project.mapArea?.crop && { mapArea: project.mapArea }), mapSkip: skip, waterPolygons: map.water.map((rings) => rings[0] ?? []),
    ...(interiors.size && { mapInteriors:interiors }), ...(monuments.size && { mapMonuments: monuments }),
    ...(map.hasTerrain && { terrainHeight: (x: number, z: number) => GROUND_Y + map.groundOffset(x, z) }),
    publicTransport: project.liveSession?.publicTransport, authoredServices: authoredPublicServices(project),
  };
  if (includeDistricts) city.districtFootprints = footprints;
  if (!furniture) return city;
  yield;
  return yield* furnishTransitInSteps(city, project, dressing, realStops, legacyStops, oldStops);
}

// A place up inside a landmark (a café in a tower's sphere) is named where it is: at the middle of its guests' floor.
function floorAnchor(frame: PlaceFrame, [x, z]: Point2): Point3 | undefined {
  const floor = frame.guestFloor ?? 0, base = frame.levels[floor], next = frame.levels[floor + 1];
  if (!floor || base === undefined) return undefined;
  return [x, base + Math.min(1.6, ((next ?? base + 3) - base) / 2), z];
}

// Places drawn between pauses (each a building with its windows and roof sign).
const PLACES_PER_STEP = 3;

// A convex loop pushed out from its centre by `distance`.
function grown(loop: Point2[], distance: number): Point2[] {
  const [cx, cz] = ringCentre(loop);
  return loop.map(([x, z]) => {
    const d = Math.hypot(x - cx, z - cz) || 1;
    return [x + (x - cx) / d * distance, z + (z - cz) / d * distance];
  });
}

// A neighbourhood framing box around a standalone organization's or team's building(s) so opening it shows
// the building on its real street with neighbouring blocks rather than zooming out to the whole city.
function neighbourhoodFrame(placed: readonly { site: { ring: readonly Point2[] } }[], mapBounds: StreetBounds): StreetBounds {
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const { site } of placed) for (const [x, z] of site.ring) {
    if (x < l) l = x;
    if (x > r) r = x;
    if (z < n) n = z;
    if (z > f) f = z;
  }
  const pad = Math.max(28, Math.min(48, Math.max(r - l, f - n) * 0.75));
  return [
    Math.max(mapBounds[0], l - pad),
    Math.min(mapBounds[1], r + pad),
    Math.max(mapBounds[2], n - pad),
    Math.min(mapBounds[3], f + pad),
  ];
}

// An urban-core framing box for a full real-map city society, anchored at the median of its placed sites so opening
// the city shows legible streets and buildings rather than the entire map as a distant island.
function cityCoreFrame(placed: readonly { site: { ring: readonly Point2[] } }[], mapBounds: StreetBounds): StreetBounds | undefined {
  const mapW = mapBounds[1] - mapBounds[0], mapD = mapBounds[3] - mapBounds[2];
  if (Math.max(mapW, mapD) <= 240) return undefined;
  const xs: number[] = [], zs: number[] = [];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const { site } of placed) {
    const [cx, cz] = ringCentre(site.ring);
    xs.push(cx);
    zs.push(cz);
    if (cx < minX) minX = cx;
    if (cx > maxX) maxX = cx;
    if (cz < minZ) minZ = cz;
    if (cz > maxZ) maxZ = cz;
  }
  xs.sort((a, b) => a - b);
  zs.sort((a, b) => a - b);
  const mid = Math.floor(xs.length / 2);
  const mx = xs[mid] ?? (mapBounds[0] + mapBounds[1]) / 2;
  const mz = zs[mid] ?? (mapBounds[2] + mapBounds[3]) / 2;
  const halfW = Math.min(mapW * 0.5, Math.max(90, Math.min(155, Math.min(maxX - minX, mapW) * 0.3)));
  const halfD = Math.min(mapD * 0.5, Math.max(80, Math.min(135, Math.min(maxZ - minZ, mapD) * 0.3)));
  const clampSpan = (center: number, half: number, lo: number, hi: number): [number, number] => {
    let a = center - half, b = center + half;
    if (a < lo) { b = Math.min(hi, b + (lo - a)); a = lo; }
    if (b > hi) { a = Math.max(lo, a - (b - hi)); b = hi; }
    return [a, b];
  };
  const [l, r] = clampSpan(mx, halfW, mapBounds[0], mapBounds[1]);
  const [n, f] = clampSpan(mz, halfD, mapBounds[2], mapBounds[3]);
  return [l, r, n, f];
}
