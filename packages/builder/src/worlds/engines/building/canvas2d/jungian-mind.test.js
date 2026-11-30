import assert from "node:assert/strict";
import { test } from "vitest";
import { buildingLayout } from "../../../shared/layout/building-layout.ts";
import { buildingMesh } from "../../../shared/canvas2d/building-mesh.js";
import { buildingLocator } from "../../../shared/canvas2d/live-anchors.js";
import { mindHome, sceneKind } from "@noopolis/model";
import { engineModule, sessionInput } from "../../../../simulation/live/index.ts";
import { presets } from "../../../../simulation/catalog/index.ts";
import { projectFromTemplate } from "../../../../simulation/catalog/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";

const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
const luna = () => projectFromTemplate(presets.find(p => p.id === "preset-luna-mind"));

test("each Jungian self is a team drawn as a robot head with a compartment per archetype", () => {
  for (const id of ["luna", "selene"]) {
    const project = projectFromTemplate(presets.find(p => p.id === "preset-" + id + "-mind"));
    assert.equal(sceneKind(project), "mind");
    const b = buildingLayout(project);
    assert.ok(b.mind);
    const rooms = new Map(b.rooms.map(r => [r.groupId, r]));
    assert.deepEqual([...rooms.keys()].sort(), [id + "-animus", id + "-council", id + "-persona", id + "-shadow"]);
    // Each archetype sits in its own compartment, the persona at the face, and the council waits empty.
    assert.deepEqual(rooms.get(id + "-shadow").people.map(p => p.id), [id + "-shadow-agent"]);
    assert.deepEqual(rooms.get(id + "-animus").people.map(p => p.id), [id + "-animus-agent"]);
    assert.deepEqual(rooms.get(id + "-persona").people.map(p => p.id), [id + "-representative"]);
    assert.equal(rooms.get(id + "-council").people.length, 0);
    assert.ok(rooms.get(id + "-council").chamber && !rooms.get(id + "-shadow").chamber, "only the empty council is a chamber");
    const face = rooms.get(id + "-persona"), council = rooms.get(id + "-council");
    assert.deepEqual([face.x, face.side, face.face], [0, 1, true], "the persona sits dead center behind the face");
    assert.equal(council.x, 0, "the council sits between the archetype compartments");
    const scene = buildingMesh(b, 0, mindHome.yaw);
    assert.equal(scene.seats.length, 3);
    // The cranium stands tall at the back of the skull and low at the brow above the face.
    const top = side => Math.max(...scene.mesh.faces.flatMap(f => f.points).filter(p => side * p[2] > b.depth / 2).map(p => p[1]));
    assert.ok(top(-1) > 4.5 && top(1) < 2, "back " + top(-1) + ", brow " + top(1));
  }
});

test("council members stand spread around the round table, not bunched in a corner", () => {
  const project = luna(), b = buildingLayout(project), locate = buildingLocator(b, project);
  const table = b.rooms.find(r => r.chamber);
  const spots = project.people.map(p => locate("luna-council", p.id).at);
  assert.equal(new Set(spots.map(String)).size, 3);
  const angles = spots.map(([x, , z]) => {
    const distance = Math.hypot(x - table.x, z - table.z);
    assert.ok(distance > 1.4 && distance < 3.1, "a member stands at the table, not in a corner, " + distance.toFixed(2) + " away");
    return Math.atan2(z - table.z, x - table.x);
  });
  for (const [i, a] of angles.entries()) for (const c of angles.slice(i + 1))
    assert.ok(Math.abs(Math.atan2(Math.sin(a - c), Math.cos(a - c))) > Math.PI / 3, "members spread around the ring");
});

test("a live day sends every archetype and the persona to the inner council and back to their compartment", () => {
  const project = luna(), input = sessionInput(projectFiles(project));
  const run = createSession(input), visited = new Map();
  for (let tick = 0; !run.step || tick < 400; tick++) {
    let out;
    try { out = run.step(); } catch (e) { if (/run closed/.test(e.message)) break; throw e; }
    for (const [place, ids] of Object.entries(out.sample.occupancy)) for (const id of ids)
      visited.set(id, (visited.get(id) || new Set()).add(place));
    if (out.done) break;
  }
  for (const person of project.people) {
    const places = visited.get(person.id);
    assert.ok(places?.has("luna-council"), person.id + " reaches the council");
    assert.ok(places.size >= 2, person.id + " also spends time in its own compartment");
  }
});
