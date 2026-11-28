import assert from "node:assert/strict";
import test from "node:test";
import { buildingLayout } from "./building-layout.js";
import { buildingMesh } from "./building-mesh.js";
import { engineModule } from "./live-engine.js";
import { sessionInput } from "./live-input.js";
import { presets } from "./presets.js";
import { projectFromTemplate } from "./projects.js";
import { sceneKind } from "./scene-kind.js";
import { projectFiles } from "./spawnfile.js";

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
    assert.equal(rooms.get(id + "-persona").side, 1, "the persona's compartment faces the front, behind the face");
    const scene = buildingMesh(b, 0, 0);
    assert.ok(scene.mesh.faces.length > 100 && scene.seats.length === 3);
  }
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
