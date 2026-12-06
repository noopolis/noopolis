import assert from "node:assert/strict";
import { test } from "vitest";
import { mindHome, sceneKind, type Society } from "@noopolis/model";
import { buildingLayout, type BuildingLayout } from "../../../shared/layout/building-layout.ts";
import { buildingMesh } from "../../../shared/three/building-mesh.ts";
import { buildingLocator } from "../../../shared/layout/live-anchors.ts";
import { engineModule, sessionInput } from "../../../../simulation/live/index.ts";
import type { SessionInput } from "../../../../simulation/live/index.ts";
import { presets, projectFromTemplate } from "../../../../simulation/catalog/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";
import type { FloorScene } from "./scene-types.ts";

interface Session { step(): { done?: boolean; sample: { occupancy: Record<string, string[]> } } }
interface Engine { createSession(input: SessionInput): Session }
type Locate = (place: string, id: string) => { at: number[] };

const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;
const floorScene: (b: BuildingLayout, floor: number, yaw: number) => FloorScene = buildingMesh;
const locator = (b: BuildingLayout, project: Society): Locate => {
  const find = buildingLocator(b, project);
  return (place, id) => ({ at: [...(find(place, id).at ?? [])] });
};
const mind = (id: string): Society => projectFromTemplate(presets.find((p) => p.id === "preset-" + id + "-mind"));
const room = (b: BuildingLayout, groupId: string) => {
  const found = b.rooms.find((r) => r.groupId === groupId);
  assert.ok(found, groupId + " has a compartment");
  return found;
};

test("each Jungian self is a team drawn as a robot head with a compartment per archetype", () => {
  const cases: [string, string[], number][] = [
    ["luna", ["luna-anima", "luna-animus", "luna-council", "luna-persona", "luna-self", "luna-shadow"], 5],
    ["selene", ["selene-animus", "selene-council", "selene-persona", "selene-shadow"], 3],
  ];
  for (const [id, expectedRooms, seats] of cases) {
    const project = mind(id);
    assert.equal(sceneKind(project), "mind");
    const b = buildingLayout(project);
    assert.ok(b.mind);
    assert.deepEqual(b.rooms.map((r) => r.groupId).sort(), expectedRooms);
    // Each archetype sits in its own compartment, the persona at the face, and the council waits empty.
    assert.deepEqual(room(b, id + "-shadow").people.map((p) => p.id), [id + "-shadow-agent"]);
    assert.deepEqual(room(b, id + "-animus").people.map((p) => p.id), [id + "-animus-agent"]);
    assert.deepEqual(room(b, id + "-persona").people.map((p) => p.id), [id + "-representative"]);
    if (id === "luna") {
      assert.deepEqual(room(b, "luna-anima").people.map((p) => p.id), ["luna-anima-agent"]);
      assert.deepEqual(room(b, "luna-self").people.map((p) => p.id), ["luna-self-agent"]);
    }
    assert.equal(room(b, id + "-council").people.length, 0);
    assert.ok(room(b, id + "-council").chamber && !room(b, id + "-shadow").chamber, "only the empty council is a chamber");
    const face = room(b, id + "-persona"), council = room(b, id + "-council");
    assert.deepEqual([face.x, face.side, face.face], [0, 1, true], "the persona sits dead center behind the face");
    assert.equal(council.x, 0, "the council sits between the archetype compartments");
    const scene = floorScene(b, 0, mindHome.yaw);
    assert.equal(scene.seats.length, seats);
    // The cranium stands tall at the back of the skull and low at the brow above the face.
    const top = (side: number): number => Math.max(...scene.mesh.faces.flatMap((f) => f.points)
      .filter((p) => side * (p[2] ?? 0) > b.depth / 2).map((p) => p[1] ?? 0));
    assert.ok(top(-1) > 4.5 && top(1) < 2, "back " + top(-1) + ", brow " + top(1));
  }
});

test("council members stand spread around the round table, not bunched in a corner", () => {
  const project = mind("luna"), b = buildingLayout(project), locate = locator(b, project);
  const table = b.rooms.find((r) => r.chamber);
  assert.ok(table);
  const spots = project.people.map((p) => locate("luna-council", p.id).at);
  assert.equal(new Set(spots.map(String)).size, 5);
  const angles = spots.map(([x = 0, , z = 0]) => {
    const distance = Math.hypot(x - table.x, z - table.z);
    assert.ok(distance > 1.4 && distance < 3.1, "a member stands at the table, not in a corner, " + distance.toFixed(2) + " away");
    return Math.atan2(z - table.z, x - table.x);
  });
  // Five members placed greedily around the ring bisect a 90 deg quadrant (~53 deg min gap > 45 deg).
  for (const [i, a] of angles.entries()) for (const c of angles.slice(i + 1))
    assert.ok(Math.abs(Math.atan2(Math.sin(a - c), Math.cos(a - c))) > Math.PI / 4, "members spread around the ring");
});

test("a live day sends every archetype and the persona to the inner council and back to their compartment", () => {
  const project = mind("luna"), run = createSession(sessionInput(projectFiles(project))), visited = new Map<string, Set<string>>();
  for (let tick = 0; tick < 400; tick++) {
    let out;
    try {
      out = run.step();
    } catch (e) {
      if (e instanceof Error && /run closed/.test(e.message)) break;
      throw e;
    }
    for (const [place, ids] of Object.entries(out.sample.occupancy)) for (const id of ids)
      visited.set(id, (visited.get(id) || new Set<string>()).add(place));
    if (out.done) break;
  }
  for (const person of project.people) {
    const places = visited.get(person.id);
    assert.ok(places?.has("luna-council"), person.id + " reaches the council");
    assert.ok(places && places.size >= 2, person.id + " also spends time in its own compartment");
  }
});
