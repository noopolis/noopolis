import assert from "node:assert/strict";
import { test } from "vitest";
import {
  buildingLayout, buildingFloor, floorInWorld, sceneCamera as cityCamera, buildingLocator, streetLocator, robotSeatHeight, robotEnamel, robotHardware, metres,
} from "../shared/layout/index.ts";
import { metropolisScene, neighborhoodScene } from "../engines/street/layout/index.ts";
import { buildingMesh, cutawayBuilder, anchorsOnly, materialRgb } from "../shared/three/index.ts";
import { gridSociety } from "../../simulation/cities/index.ts";
import { placeAt } from "../shared/view/index.ts";
import { emptySociety, teamFields, type Society } from "@noopolis/model";
import { summitScene } from "../engines/building/index.ts";
import { summitWorld } from "../../simulation/summit/index.ts";

import type { CityMesh, CitySolids, MeshFace, SeatedBody } from "../shared/three/index.ts";
import type { CutawayPlace, Point3, Anchor, Placed } from "../shared/layout/index.ts";

// A lookup that must hit: the test world always has the place, room or person it names.
function need<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new Error("Missing " + what);
  return value;
}
const placed = (anchor: Anchor): Placed => {
  if (anchor.offstage) throw new Error("Offstage");
  return anchor;
};
// The mesh builders have given a street building its shell span by now.
const shape = (site: { building: object }): CutawayPlace => site.building as CutawayPlace;
const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 1e-8, `${a} should equal ${b}`);
// A robot body with its position as the three numbers it always has.
type Body = Omit<SeatedBody, "at"> & { at: Point3 };
const at = (scene: { mesh: CitySolids }, id: string): Body => {
  const body = need(scene.mesh.robotBodies.find(body => body.id === id), id);
  return { ...body, at: [body.at[0] ?? NaN, body.at[1] ?? NaN, body.at[2] ?? NaN] };
};
const nearestTo = (z: number) => (a: Point3, b: Point3): number => Math.abs(a[2] - z) - Math.abs(b[2] - z);

function horizontalTops(mesh: CityMesh, body: { id: string }, hex: string): MeshFace[] {
  return need(mesh.owners.get(body.id), body.id).faces.filter(face => !face.figure && face.paint.rgb === materialRgb(hex) &&
    face.points.every(p => p[1] === face.points[0]?.[1]));
}

function center(face: MeshFace): Point3 {
  const sum: Point3 = [0, 0, 0];
  for (const point of face.points) for (const i of [0, 1, 2] as const) sum[i] = sum[i] + (point[i] ?? NaN) / face.points.length;
  return sum;
}

test("a resident's body follows the actual home, desk and school chair with its portrait and working surface", () => {
  const project = gridSociety(4), city = neighborhoodScene(project, false, false);
  const cut = cutawayBuilder(city.mesh);
  const locate = streetLocator(city, project, key => ({ site: city.places.get(key) }));
  const sample = project.people.filter(p => p.id === "nora-lin" || p.id === "mina-lin");
  assert.ok(sample.some(p => p.householdRole === "child") && sample.some(p => p.householdRole !== "child"));
  for (const person of sample) {
    const child = person.householdRole === "child", size = child ? .77 : 1;
    const sites = need(city.memberships.get(person.id), person.id);
    assert.equal(sites.length, 2);
    for (const site of sites) {
      const inHome = site.kind === "house", room = need(cut(shape(site), site.floor, 1, 0), site.id);
      const actor = at(room, person.id), live = placed(locate(site.id, person.id));
      assert.deepEqual(actor.hardware, robotHardware(person.id));
      assert.equal(actor.ink, materialRgb(robotEnamel(actor.hardware)));
      assert.deepEqual([actor.at[0], actor.at[2]], [live.at[0], live.at[2]]);
      assert.deepEqual(live.inside, { id: site.building.id, floor: site.floor });
      near(actor.scale, size * room.inside.sy);
      assert.equal(actor.posture, inHome ? "standing" : "seated");
      if (inHome) near(actor.at[1], room.inside.base + .14 * room.inside.sy);
      else {
        // A pupil faces the board at the back of the classroom; an office worker faces the screen toward the door.
        const facing = child ? -1 : 1;
        near(actor.heading, facing * Math.PI / 2);
        const chairColor = child ? "#83a39a" : "#7f9b96";
        const chair = need(horizontalTops(room.mesh, actor, chairColor).map(center).sort(nearestTo(actor.at[2]))[0], "chair");
        near(actor.at[1] + actor.scale * robotSeatHeight, chair[1]);
        const [station] = horizontalTops(room.mesh, actor, child ? "#a8bdad" : "#738683");
        assert.ok(station);
        assert.ok(facing * (center(station)[2] - actor.at[2]) > 0);
        const reach = Math.min(...station.points.map(p => facing * ((p[2] ?? NaN) - actor.at[2])));
        assert.ok(reach > .25 * actor.scale && reach < .49 * actor.scale, "keyboard or notebook within arm's reach");
        const surfaceY = need(station.points[0]?.[1], "writing surface height");
        if (child) assert.ok(Math.abs(surfaceY - (actor.at[1] + .776 * actor.scale)) < .07 * actor.scale);
        else {
          const desk = need(horizontalTops(room.mesh, actor, "#d4b38b")[0], "desktop");
          const deskY = center(desk)[1];
          near(deskY, chair[1] + need(actor.rest?.top, "desk contact height"));
          // The keyboard's top sits four centimetres above the metric desktop.
          near(surfaceY, deskY + metres(.04) * room.inside.sy);
        }
      }
      const closed = floorInWorld(shape(site), site.floor, anchorsOnly);
      assert.equal(closed.faces.length, 0);
      assert.equal(closed.robotBodies, undefined);
      assert.deepEqual(closed.seats, room.inside.seats);
    }
  }
});

test("moved summit decks preserve real seats, floor height, picking and the direction of the table", () => {
  const project = summitWorld("G20"), layout = buildingLayout(project);
  const room = need(layout.rooms.find(r => r.floor > 0 && r.people.length > 1), "a delegation upstairs");
  assert.ok(room.delegation);
  const floor = buildingFloor(layout, room.floor), stacked = buildingMesh(layout, room.floor, .5);
  for (const [plan, narrow] of [[false, false], [true, false], [false, true]] as const) {
    const scene = summitScene(layout, .5, plan, narrow);
    const centers = new Map(scene.labels.map(label => [label.room.key, label.center]));
    const shifts = new Map(scene.labels.map(({ room: r, center: c }) => {
      const [x = NaN, , z = NaN] = need(c, "label center");
      return [r.floor, [x - r.x, z - r.z]];
    }));
    const locate = buildingLocator(layout, project, index => shifts.get(index));
    const [cx = NaN, , cz = NaN] = need(centers.get(room.key), room.key);
    assert.equal(scene.mesh.robotBodies.length, project.people.length);
    const level = need(scene.levels[room.floor], "level").layer;
    for (const person of room.people) {
      const local = at(floor, person.id), raised = at(stacked, person.id), shown = at(scene, person.id);
      const seat = placed(locate(room.key, person.id));
      near(raised.at[1], local.at[1] + .57 + room.floor * layout.story);
      near(shown.at[1], raised.at[1]);
      near(shown.at[0], seat.at[0]);
      near(shown.at[2], seat.at[2]);
      near(shown.heading, Math.atan2(cz - shown.at[2], cx - shown.at[0]));
      const spans = need(scene.mesh.figures.get(person.id), person.id);
      assert.ok(spans.length && spans.every(([from, to]) => from >= level.first && to <= level.end));
      const view = cityCamera(scene.bounds, scene.height, { yaw: 0, tilt: 0, zoom: 2, orbitPan: { x: 0, y: 0 } }, 700, 520, true, shown.at);
      const pixel = view.project(shown.at);
      assert.equal(placeAt(scene.mesh, view, pixel.x, pixel.y), person.id);
    }
  }
});

test("Roman residents stand at their loom or mill and sit on the clerk's actual writing stool", () => {
  const project: Society = emptySociety("Ostia");
  project.projectType = "society";
  project.sceneRenderer = "rome";
  project.worldLayout = "rome";
  project.teams.push(
    { ...teamFields("ostia", "Ostia"), groupType: "Circle", mapSymbol: "district", sceneRenderer: "rome", worldLayout: "metropolis" },
    { ...teamFields("ostia-household", "House of the Claudii", "ostia"), groupType: "Household", mapSymbol: "house" },
    { ...teamFields("ostia-workplace", "Harbor Granary", "ostia"), groupType: "Organization", mapSymbol: "office", buildingUse: "granary" },
  );
  project.people.push(
    { id: "anchora-03", name: "ANCHORA-03", role: "Port clerk", story: "", goal: "", instructions: "", teamIds: ["ostia-household", "ostia-workplace"], householdRole: "adult", traits: [], tools: [] },
    { id: "modius-04", name: "MODIUS-04", role: "Grain steward", story: "", goal: "", instructions: "", teamIds: ["ostia-household", "ostia-workplace"], householdRole: "adult", traits: [], tools: [] },
  );
  const city = metropolisScene(project, false, false);
  const cut = cutawayBuilder(city.mesh);
  for (const id of ["ostia-household", "ostia-workplace"]) {
    const site = need(city.places.get(id), id), room = need(cut(shape(site), site.floor, 1, .3), id);
    for (const seat of room.inside.seats) {
      const body = at(room, seat.p.id);
      assert.equal(body.posture, seat.seated ? "seated" : "working");
      near(body.heading, Math.PI / 2);
      if (seat.seated) {
        assert.equal(seat.station, "Writing table");
        const stool = need(horizontalTops(room.mesh, body, "#936343").map(center).sort(nearestTo(body.at[2]))[0], "stool");
        near(body.at[1] + robotSeatHeight * body.scale, stool[1]);
      } else near(body.at[1], room.inside.base + .14 * room.inside.sy);
    }
  }
});
