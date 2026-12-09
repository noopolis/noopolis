import assert from "node:assert/strict";
import { test } from "vitest";
import { gridSociety } from "../../../../simulation/catalog/index.ts";
import { floorInWorld } from "../../../shared/layout/city-floors.ts";
import { anchorsOnly, materialRgb } from "../../../shared/three/city-mesh.ts";
import { detailedRobotParts } from "../../../shared/three/robot-body.ts";
import { robotPillowHeight, robotPillowOffset } from "../../../shared/layout/robot-measures.ts";
import { simpleSleepingRobot } from "../../../shared/three/robot-body-sleep.ts";
import { robotHardware } from "../../../shared/layout/robot-hardware.ts";
import { emptySociety, teamFields, type Person, type Society } from "@noopolis/model";
import { metropolisScene, neighborhoodScene } from "./street-models.ts";
import { streetContext } from "./street-paths-context.ts";
import { trafficPoint } from "../../../shared/layout/traffic-render.ts";
import type { Point } from "../../../shared/layout/scene-camera.ts";
import type { MeshFace } from "../../../shared/three/city-mesh.ts";
import type { CutawayPlace } from "../../../shared/layout/interior-types.ts";
import type { IndoorRoute, WalkLeg } from "../../../shared/layout/indoor-walk.ts";
import type { Anchor, IndoorFoot, Placed } from "../../../shared/layout/live-anchor-types.ts";

// What the tests read of a street home: the building it is in, its floor and its household.
interface Home { id: string; floor: number; members: Person[]; building: CutawayPlace }
// The scene builders hand back places that the mesh builders have finished (shell span, entrance).
function homeOf(scene: { places?: ReadonlyMap<string, { id: string; floor: number; members: Person[]; building: object }> },
  id: string): Home {
  const place = scene.places?.get(id);
  if (!place) throw new Error("No place " + id);
  return { id: place.id, floor: place.floor, members: place.members, building: place.building as CutawayPlace };
}
const placed = (anchor: Anchor): Placed => {
  if (anchor.offstage) throw new Error("Offstage");
  return anchor;
};
const isRoute = (route: IndoorRoute | IndoorFoot): route is IndoorRoute => "legs" in route;
const legsOf = (origin: Placed): WalkLeg[] => {
  const route = origin.indoor?.(origin, undefined);
  return route && isRoute(route) ? route.legs : [];
};
const along = (a: Point, b: Point): number[] => [0, 1, 2].map(i => (b[i] ?? NaN) - (a[i] ?? NaN));
type Span = [number, number];
type Box = [Span, Span, Span];

const sortedIds = (list: { id: string }[]): string[] => list.map(p => p.id).sort();

function topFaces(floor: { faces: MeshFace[] }, color: string): MeshFace[] {
  return floor.faces.filter(f => f.paint.rgb === materialRgb(color) && f.points.every(p => p[1] === f.points[0]?.[1]));
}

function bounds(points: Point[]): Box {
  const range = (i: number): Span => [Math.min(...points.map(p => p[i] ?? NaN)), Math.max(...points.map(p => p[i] ?? NaN))];
  return [range(0), range(1), range(2)];
}

function verifyBeds(building: CutawayPlace, index: number, people: { id: string }[], roman = false) {
  const floor = floorInWorld(building, index), closed = floorInWorld(building, index, anchorsOnly);
  assert.deepEqual(floor.beds, closed.beds);
  assert.equal(closed.faces.length, 0);
  assert.deepEqual(sortedIds(floor.beds), sortedIds(people));
  const pillows = topFaces(floor, roman ? "#e2c393" : "#fff0ce").map(f => bounds(f.points));
  const mattresses = topFaces(floor, roman ? "#eee0b6" : "#f1dfbc").map(f => bounds(f.points));
  const onBed = new Map<Box, Box[]>();
  for (const bed of floor.beds) {
    const { at: [x, y, z], scale, heading, id } = bed;
    const px = x + Math.cos(heading) * robotPillowOffset * scale;
    const pz = z + Math.sin(heading) * robotPillowOffset * scale;
    const pillow = pillows.find(([xs, , zs]) => Math.abs(px - (xs[0] + xs[1]) / 2) < 1e-7 &&
      Math.abs(pz - (zs[0] + zs[1]) / 2) < 1e-7);
    assert.ok(pillow, id + " has their own pillow");
    assert.ok(Math.abs(y + robotPillowHeight * scale - pillow[1][1]) < .02 * scale);
    const mattress = mattresses.find(([xs, , zs]) => x >= xs[0] && x <= xs[1] && z >= zs[0] && z <= zs[1]);
    assert.ok(mattress);
    const hardware = robotHardware(id), turn = [Math.cos(heading), Math.sin(heading)];
    const pose = { at: bed.at, scale, turn, step: 0 };
    const shapes = [...detailedRobotParts(hardware, "sleeping"), simpleSleepingRobot(hardware)];
    const all = shapes.flatMap(shape => shape.faces.flatMap(face => face.points.map(p => trafficPoint(p, pose))));
    const body = bounds(all);
    for (const axis of [0, 2] as const) {
      assert.ok(body[axis][0] >= mattress[axis][0] && body[axis][1] <= mattress[axis][1], id + " fits their mattress");
    }
    let berths = onBed.get(mattress);
    if (!berths) onBed.set(mattress, berths = []);
    for (const previous of berths)
      assert.ok(previous[0][1] < body[0][0] || previous[0][0] > body[0][1], "partners have separate berths");
    berths.push(body);
  }
  return { floor, onBed };
}

test("adult, shared and child berths match actual pillows, including in stacked apartments", () => {
  const project = gridSociety(2);
  // Keep home-2 partnered (shared bed) and home-1 unpartnered (individual beds) to cover both cases.
  project.relations = project.relations.filter(
    r => !(r.type === "Is partnered with" && (r.from === "nora-lin" || r.to === "nora-lin")),
  );
  for (const scene of [neighborhoodScene(project, false, false), metropolisScene(project, false, false)]) {
    const [firstHome, secondHome] = ["home-1", "home-2"].map(id => homeOf(scene, id)) as [Home, Home];
    const homes = [firstHome, secondHome];
    if (firstHome.building === secondHome.building) assert.notEqual(firstHome.floor, secondHome.floor);
    for (const home of homes) {
      const { floor, onBed } = verifyBeds(home.building, home.floor, home.members);
      for (const child of home.members.filter(p => p.householdRole === "child")) {
        const bed = floor.beds.find(b => b.id === child.id);
        assert.ok(bed && bed.scale <= floor.sy * .77);
      }
      const sharing = [...onBed.values()].filter(berths => berths.length === 2);
      assert.equal(sharing.length, home.id === "home-2" ? 1 : 0);
    }
    const office = homeOf(scene, "north-press");
    assert.deepEqual(floorInWorld(office.building, office.floor, anchorsOnly).beds, []);
  }
});

function romanTownFixture(): Society {
  const s = emptySociety("Ostia");
  s.projectType = "society";
  s.sceneRenderer = "rome";
  s.worldLayout = "rome";
  s.teams.push(
    { ...teamFields("ostia", "Ostia"), groupType: "Circle", mapSymbol: "district", sceneRenderer: "rome", worldLayout: "metropolis" },
    { ...teamFields("ostia-household", "House of the Claudii", "ostia"), groupType: "Household", mapSymbol: "house" },
    { ...teamFields("ostia-workplace", "Harbor Granary", "ostia"), groupType: "Organization", mapSymbol: "office", buildingUse: "granary" },
  );
  s.people.push(
    { id: "anchora-03", name: "ANCHORA-03", role: "Port clerk", story: "", goal: "", instructions: "", teamIds: ["ostia-household", "ostia-workplace"], householdRole: "adult", traits: [], tools: [] },
    { id: "modius-04", name: "MODIUS-04", role: "Grain steward", story: "", goal: "", instructions: "", teamIds: ["ostia-household", "ostia-workplace"], householdRole: "adult", traits: [], tools: [] },
  );
  return s;
}

test("a Roman home keeps its workers downstairs by day and its own beds upstairs, including a shared Roman bed", () => {
  for (const couple of [false, true]) {
    const project = romanTownFixture();
    const owners = project.people.filter(p => p.teamIds.includes("ostia-household"));
    const [first, second] = owners;
    if (couple && first && second) {
      project.relations.push({ id: "ostia-partners", from: first.id, to: second.id, type: "Is partnered with", note: "" });
      const child = { ...first, id: "young-clerk", householdRole: "child", teamIds: ["ostia-household"] };
      project.people.push(child);
      owners.push(child);
    }
    const home = homeOf(metropolisScene(project, false, false), "ostia-household");
    const { floor: day } = verifyBeds(home.building, 0, [], true);
    assert.deepEqual(day.seats.map(s => s.station).sort(), ["Hand mill", "Upright loom"]);
    const { floor: night, onBed } = verifyBeds(home.building, 1, owners, true);
    assert.deepEqual(night.seats.map(s => s.p.id), couple ? ["young-clerk"] : []);
    assert.ok(night.base > day.ceiling);
    assert.equal([...onBed.values()].some(berths => berths.length === 2), couple);
  }
});

test("an occupied bedside leaves the apartment stair and every bedroom doorway clear", () => {
  const project = gridSociety(20, { layout: "metropolis" }), context = streetContext(project)();
  if (!context) throw new Error("No street scene");
  const { city, locate } = context;
  for (const name of ["home-2", "home-6"]) {
    const building: { unitSites: readonly { id: string; members: readonly Person[] }[] } | undefined = city.places.get(name)?.building;
    if (!building) throw new Error("No place " + name);
    const resident = new Map(building.unitSites.flatMap(site => site.members.map((p): [string, Placed] => [p.id, placed(locate(site.id, p.id))])));
    for (const [id, origin] of resident) for (const leg of legsOf(origin)) {
      if (leg.a.floor !== leg.b.floor || ![leg.a.surface, leg.b.surface].includes("doorway")) continue;
      const d = along(leg.a.at, leg.b.at);
      for (const [other, rest] of resident) {
        if (id === other || leg.a.floor !== rest.inside?.floor) continue;
        const rel = along(leg.a.at, rest.at);
        const t = Math.max(0, Math.min(1, d.reduce((sum, n, i) => sum + n * (rel[i] ?? NaN), 0) / (leg.span ** 2)));
        const gap = Math.hypot(...rel.map((v, i) => v - t * (d[i] ?? NaN)));
        assert.ok(gap >= .65 * (rest.interiorScale ?? NaN), id + " cannot pass the bedside occupied by " + other);
      }
    }
  }
});
