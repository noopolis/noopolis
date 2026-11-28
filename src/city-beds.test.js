import assert from "node:assert/strict";
import test from "node:test";
import { canalWard } from "./canal-ward.js";
import { floorInWorld } from "./city-cutaway.js";
import { anchorsOnly, materialRgb } from "./city-mesh.js";
import { detailedRobotParts, robotPillowHeight, robotPillowOffset, simpleSleepingRobot } from "./robot-body.js";
import { robotHardware } from "./robot-design.js";
import { romanEmpire } from "./roman-empire-preset.js";
import { sceneBranch } from "./scene-kind.js";
import { metropolisScene, neighborhoodScene } from "./street-models.js";
import { trafficPoint } from "./traffic-render.js";

const sortedIds = list => list.map(p => p.id).sort();

function topFaces(floor, color) {
  return floor.faces.filter(f => f.paint.rgb === materialRgb(color) && f.points.every(p => p[1] === f.points[0][1]));
}

function bounds(points) {
  return [0, 1, 2].map(i => [
    Math.min(...points.map(p => p[i])), Math.max(...points.map(p => p[i])),
  ]);
}

function verifyBeds(building, index, people, roman = false) {
  const floor = floorInWorld(building, index), closed = floorInWorld(building, index, anchorsOnly);
  assert.deepEqual(floor.beds, closed.beds);
  assert.equal(closed.faces.length, 0);
  assert.deepEqual(sortedIds(floor.beds), sortedIds(people));
  const pillows = topFaces(floor, roman ? "#e2c393" : "#fff0ce").map(f => bounds(f.points));
  const mattresses = topFaces(floor, roman ? "#eee0b6" : "#f1dfbc").map(f => bounds(f.points));
  const onBed = new Map();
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
    for (const axis of [0, 2]) {
      assert.ok(body[axis][0] >= mattress[axis][0] && body[axis][1] <= mattress[axis][1], id + " fits their mattress");
    }
    if (!onBed.has(mattress)) onBed.set(mattress, []);
    for (const previous of onBed.get(mattress))
      assert.ok(previous[0][1] < body[0][0] || previous[0][0] > body[0][1], "partners have separate berths");
    onBed.get(mattress).push(body);
  }
  return { floor, onBed };
}

test("adult, shared and child berths match actual pillows, including in stacked apartments", () => {
  const project = canalWard(2);
  for (const scene of [neighborhoodScene(project, false, false), metropolisScene(project, false, false)]) {
    const homes = ["home-alder", "home-amber"].map(id => scene.places.get(id));
    if (homes[0].building === homes[1].building) assert.notEqual(homes[0].floor, homes[1].floor);
    for (const home of homes) {
      const { floor, onBed } = verifyBeds(home.building, home.floor, home.members);
      for (const child of home.members.filter(p => p.householdRole === "child")) {
        const bed = floor.beds.find(b => b.id === child.id);
        assert.ok(bed.scale <= floor.sy * .77);
      }
      const sharing = [...onBed.values()].filter(berths => berths.length === 2);
      assert.equal(sharing.length, home.id === "home-amber" ? 1 : 0);
    }
    const office = scene.places.get("lockside-works");
    assert.deepEqual(floorInWorld(office.building, office.floor, anchorsOnly).beds, []);
  }
});

test("Ostia keeps its workers downstairs by day and its own beds upstairs, including a shared Roman bed", () => {
  for (const couple of [false, true]) {
    const project = sceneBranch(romanEmpire(), "ostia");
    const owners = project.people.filter(p => p.teamIds.includes("ostia-household"));
    if (couple) {
      project.relations.push({ from: owners[0].id, to: owners[1].id, type: "Is partnered with" });
      const child = { ...owners[0], id: "young-clerk", householdRole: "child", teamIds: ["ostia-household"] };
      project.people.push(child);
      owners.push(child);
    }
    const home = metropolisScene(project, false, false).places.get("ostia-household");
    const { floor: day } = verifyBeds(home.building, 0, [], true);
    assert.deepEqual(day.seats.map(s => s.station).sort(), ["Hand mill", "Upright loom"]);
    const { floor: night, onBed } = verifyBeds(home.building, 1, owners, true);
    assert.deepEqual(night.seats.map(s => s.p.id), couple ? ["young-clerk"] : []);
    assert.ok(night.base > day.ceiling);
    assert.equal([...onBed.values()].some(berths => berths.length === 2), couple);
  }
});
