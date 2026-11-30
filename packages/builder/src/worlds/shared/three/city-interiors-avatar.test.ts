// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { buildingLayout } from "../layout/building-layout.ts";
import { metropolisScene, neighborhoodScene } from "../../engines/street/three/street-models.ts";
import { buildingFloor, buildingMesh } from "./building-mesh.ts";
import { canalWard, registryWorld } from "../../../simulation/catalog/index.ts";
import { cutawayBuilder, floorInWorld } from "./city-cutaway.ts";
import { anchorsOnly, materialRgb } from "./city-mesh.ts";
import { sceneCamera as cityCamera } from "../layout/scene-camera.ts";
import { placeAt } from "../view/scene-picking.ts";
import { buildingLocator, streetLocator } from "./live-anchors.ts";
import { robotSeatHeight } from "./robot-body-chassis.ts";
import { robotEnamel, robotHardware } from "../layout/robot-hardware.ts";
import { sceneBranch } from "@noopolis/model";
import { summitScene } from "../../engines/building/view/summit-scene.ts";
import { summitWorld } from "../../../simulation/summit/index.ts";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} should equal ${b}`);
const at = (scene, id) => scene.mesh.robotBodies.find(body => body.id === id);

function horizontalTops(mesh, body, hex) {
  return mesh.owners.get(body.id).faces.filter(face => !face.figure && face.paint.rgb === materialRgb(hex) &&
    face.points.every(p => p[1] === face.points[0][1]));
}

function center(face) {
  return face.points.reduce((sum, point) => sum.map((v, i) => v + point[i] / face.points.length), [0, 0, 0]);
}

test("a resident's body follows the actual home, desk and school chair with its portrait and working surface", () => {
  const project = canalWard(1), city = neighborhoodScene(project, false, false);
  const cut = cutawayBuilder(city.mesh);
  const locate = streetLocator(city, project, key => ({ site: city.places.get(key) }));
  for (const person of project.people) {
    const child = person.householdRole === "child", size = child ? .77 : 1;
    const sites = city.memberships.get(person.id);
    assert.equal(sites.length, 2);
    for (const site of sites) {
      const inHome = site.kind === "house", room = cut(site.building, site.floor, 1, 0);
      const actor = at(room, person.id), live = locate(site.id, person.id);
      assert.deepEqual(actor.hardware, robotHardware(person.id));
      assert.equal(actor.ink, materialRgb(robotEnamel(actor.hardware)));
      assert.deepEqual([actor.at[0], actor.at[2]], [live.at[0], live.at[2]]);
      assert.deepEqual(live.inside, { id: site.building.id, floor: site.floor });
      near(actor.scale, size * room.inside.sy);
      assert.equal(actor.posture, inHome ? "standing" : "seated");
      if (inHome) near(actor.at[1], room.inside.base + .14 * room.inside.sy);
      else {
        near(actor.heading, Math.PI / 2);
        const chairColor = child ? "#83a39a" : "#7f9b96";
        const chair = horizontalTops(room.mesh, actor, chairColor).map(center).sort((a, b) =>
          Math.abs(a[2] - actor.at[2]) - Math.abs(b[2] - actor.at[2]))[0];
        near(actor.at[1] + actor.scale * robotSeatHeight, chair[1]);
        const [station] = horizontalTops(room.mesh, actor, child ? "#a8bdad" : "#738683");
        assert.ok(center(station)[2] > actor.at[2]);
        const reach = Math.min(...station.points.map(p => p[2])) - actor.at[2];
        assert.ok(reach > .25 * actor.scale && reach < .49 * actor.scale, "keyboard or notebook within arm's reach");
        assert.ok(Math.abs(station.points[0][1] - (actor.at[1] + .776 * actor.scale)) < .07 * actor.scale);
      }
      const closed = floorInWorld(site.building, site.floor, anchorsOnly);
      assert.equal(closed.faces.length, 0);
      assert.equal(closed.robotBodies, undefined);
      assert.deepEqual(closed.seats, room.inside.seats);
    }
  }
});

test("moved summit decks preserve real seats, floor height, picking and the direction of the table", () => {
  const project = summitWorld("G20"), layout = buildingLayout(project);
  const room = layout.rooms.find(r => r.floor > 0 && r.people.length > 1);
  assert.ok(room.delegation);
  const floor = buildingFloor(layout, room.floor), stacked = buildingMesh(layout, room.floor, .5);
  for (const [plan, narrow] of [[false, false], [true, false], [false, true]]) {
    const scene = summitScene(layout, .5, plan, narrow);
    const centers = new Map(scene.labels.map(label => [label.room.key, label.center]));
    const shifts = new Map(scene.labels.map(({ room: r, center: c }) => [r.floor, [c[0] - r.x, c[2] - r.z]]));
    const locate = buildingLocator(layout, project, index => shifts.get(index));
    const [cx, , cz] = centers.get(room.key);
    assert.equal(scene.mesh.robotBodies.length, project.people.length);
    const level = scene.levels[room.floor].layer;
    for (const person of room.people) {
      const local = at(floor, person.id), raised = at(stacked, person.id), shown = at(scene, person.id);
      const seat = locate(room.key, person.id);
      near(raised.at[1], local.at[1] + .57 + room.floor * layout.story);
      near(shown.at[1], raised.at[1]);
      near(shown.at[0], seat.at[0]);
      near(shown.at[2], seat.at[2]);
      near(shown.heading, Math.atan2(cz - shown.at[2], cx - shown.at[0]));
      const spans = scene.mesh.figures.get(person.id);
      assert.ok(spans.length && spans.every(([from, to]) => from >= level.first && to <= level.end));
      const view = cityCamera(scene.bounds, scene.height, { zoom: 2, orbitPan: { x: 0, y: 0 } }, 700, 520, true, shown.at);
      const pixel = view.project(shown.at);
      assert.equal(placeAt(scene.mesh, view, pixel.x, pixel.y), person.id);
    }
  }
});

test("Roman residents stand at their loom or mill and sit on the clerk's actual writing stool", () => {
  const project = sceneBranch(registryWorld("society/roman-empire"), "ostia"), city = metropolisScene(project, false, false);
  const cut = cutawayBuilder(city.mesh);
  for (const id of ["ostia-household", "ostia-workplace"]) {
    const site = city.places.get(id), room = cut(site.building, site.floor, 1, .3);
    for (const seat of room.inside.seats) {
      const body = at(room, seat.p.id);
      assert.equal(body.posture, seat.seated ? "seated" : "working");
      near(body.heading, Math.PI / 2);
      if (seat.seated) {
        assert.equal(seat.station, "Writing table");
        const stool = horizontalTops(room.mesh, body, "#936343").map(center).sort((a, b) =>
          Math.abs(a[2] - body.at[2]) - Math.abs(b[2] - body.at[2]))[0];
        near(body.at[1] + robotSeatHeight * body.scale, stool[1]);
      } else near(body.at[1], room.inside.base + .14 * room.inside.sy);
    }
  }
});
