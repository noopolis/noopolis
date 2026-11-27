import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { buildingLayout } from "./building-layout.js";
import { buildingFloor } from "./building-mesh.js";
import { anchorsOnly } from "./city-mesh.js";
import { designFiles } from "./io.js";
import { buildingLocator } from "./live-anchors.js";
import { agentPose, normalizeLiveFrame } from "./live-frame.js";
import { frameTransition } from "./live-motion.js";
import { teamFields } from "./model.js";
import { blankProject } from "./projects.js";
import { summitScene } from "./summit-scene.js";

const distance = (p, q) => Math.hypot(...p.map((value, i) => value - q[i]));

async function visit(t, skin, count) {
  const project = blankProject("Untitled", "organization", skin);
  project.name = "Kestrel Cartography";
  const root = project.teams[0];
  root.name = "Instrument makers";
  const names = ["binding", "copper", "dye", "foils", "lacquers", "pigments", "quills", "shells", "vellum"].slice(0, count);
  for (const id of names) {
    project.teams.push({ ...teamFields(id, "Workshop " + id, root.id), groupType: "Team" });
    project.people.push({ id: "maker-" + id, name: "Maker " + id, role: "Cartographer", teamIds: [id], traits: [], tools: [], trips: [] });
  }
  const person = project.people.at(-1), from = names.at(-1), to = names.at(-2);
  person.trips.push({ id: "review", from, to, departure: "09:00", minutes: 10, mode: "Walk", channels: [] });
  const files = designFiles(project), dir = await mkdtemp(path.join(tmpdir(), "noopolis-building-walk-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const engine = path.join(dir, "engine.mjs");
  await writeFile(engine, files["preview/engine.mjs"]);
  const { createSession, sessionInput } = await import(pathToFileURL(engine));
  const session = createSession(sessionInput(files));
  assert.deepEqual(session.warnings, []);
  const ticks = Array.from({ length: 5 }, () => session.step());
  assert.equal(ticks[2].sample.variables.local_minute, 9 * 60);
  assert.deepEqual([ticks[2].sample.transit[0].agent, ticks[2].sample.transit[0].from, ticks[2].sample.transit[0].to],
    [person.id, from, to]);
  assert.equal(ticks[4].sample.variables.local_minute, 9 * 60 + 10);
  assert.ok(ticks[4].sample.occupancy[to].includes(person.id));
  const frames = [];
  const resident = frame => normalizeLiveFrame(frame).agents.find(p => p.id === person.id);
  for (let i = 2; i < 4; i++) {
    const between = frameTransition(ticks[i].frame, ticks[i + 1].frame);
    for (let j = 0; j < 400; j++) frames.push(resident(between(j / 400)));
  }
  frames.push(resident(ticks[4].frame));
  const layout = buildingLayout(project), locate = buildingLocator(layout, project);
  const poses = frames.map(frame => agentPose(frame, locate));
  const floors = layout.floors.map((_, i) => buildingFloor(layout, i, { mesh: anchorsOnly }));
  for (const pose of poses) {
    const [x, , z] = pose.at;
    for (const [a, b] of floors[pose.inside.floor].partitions) {
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz)));
      assert.ok(Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t) > .045, "the route stays clear of every room partition");
    }
  }
  return { project, layout, floors, frames, poses, locate, from, to, id: person.id };
}

test("a renamed standalone organization walks its authored ten-minute visit through room openings and the stairwell", async t => {
  const { layout, floors: [lower, upper], poses, locate, from, to, id } = await visit(t, "building", 7);
  const start = locate(from, id), end = locate(to, id);
  assert.deepEqual(poses[0].at, start.at);
  assert.deepEqual(poses.at(-1).at, end.at);
  assert.equal(start.inside.floor, 1);
  assert.equal(end.inside.floor, 0);
  assert.ok(poses.every(p => p.inside?.id === layout.root.id));
  for (const [floor, room] of [[upper, from], [lower, to]]) {
    const i = floor.labels.findIndex(l => l.room.groupId === room);
    const [x, , z] = floor.passages[i].door;
    assert.ok(poses.some(p => p.surface === "doorway" && Math.hypot(p.at[0] - x, p.at[2] - z) < .04));
  }
  const climbing = poses.filter(p => p.at[1] > end.at[1] + .001 && p.at[1] < start.at[1] - .001);
  assert.ok(climbing.length > 10);
  for (const p of climbing) {
    const rise = (p.at[1] - end.at[1]) / layout.story;
    const aligned = lower.stairs.foot.map((n, i) => n + (upper.stairs.top[i] - n) * rise);
    assert.ok(Math.hypot(p.at[0] - aligned[0], p.at[2] - aligned[2]) < .00001);
  }
  const exit = Array.from({ length: 201 }, (_, i) => agentPose({
    id, from, to: "outside", moving: true, progress: .14 * i / 200, bend: 0,
  }, locate));
  assert.ok(exit.some(p => p.inside?.floor === 0 && p.surface === "hall"));
  assert.ok(distance(exit.at(-1).at, start.door) < .00001);
});

test("summit delegates walk around the plenary table and keep their progress in every deck projection", async t => {
  const { project, layout, frames, poses } = await visit(t, "summit", 9);
  assert.ok(poses.some(p => p.inside.floor === 0 && Math.abs(p.at[0]) < .1 && Math.abs(p.at[2]) > 2.2));
  const rx = Math.min(layout.width * .32, 5.6);
  for (const p of poses.filter(p => p.inside.floor === 0 && p.at[1] < 1))
    assert.ok((p.at[0] / rx) ** 2 + (p.at[2] / 1.05) ** 2 > 1, "the physical plenary table stays clear");
  let offsets = new Map();
  const locate = buildingLocator(layout, project, floor => offsets.get(floor));
  for (const [plan, narrow] of [[false, false], [true, false], [false, true]]) {
    const scene = summitScene(layout, .44, plan, narrow);
    offsets = new Map(scene.labels.map(({ room, center }) => [room.floor, [center[0] - room.x, center[2] - room.z]]));
    let previous;
    for (const [i, frame] of frames.entries()) {
      const view = agentPose(frame, locate), real = poses[i], [x, y, z] = real.at;
      const fraction = Math.max(0, Math.min(1, (y - poses.at(-1).at[1]) / layout.story));
      const a = offsets.get(0), b = offsets.get(1);
      assert.ok(distance(view.at, [x + a[0] + (b[0] - a[0]) * fraction, y, z + a[1] + (b[1] - a[1]) * fraction]) < .00001);
      assert.equal(view.inside.floor, real.inside.floor);
      assert.equal(view.stride, real.stride);
      if (previous) assert.ok(distance(previous, view.at) < 1.3, "presentation stays continuous between storeys");
      previous = view.at;
    }
  }
});
