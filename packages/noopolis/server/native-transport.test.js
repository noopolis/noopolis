import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { parse, stringify } from "yaml";
import { canalMetropolis } from "@noopolis/builder/canal-ward.js";
import { FORMAT } from "@noopolis/builder/model.js";
import { blankProject, projectFromTemplate } from "@noopolis/builder/projects.js";
import { authoredTransportModes, configurePublicTransport, readPublicTransport } from "@noopolis/builder/public-transport.js";
import { editorTransitCapacity, installWorldPackage } from "@noopolis/builder/simulation.js";
import { projectFiles } from "@noopolis/builder/spawnfile.js";
import { presets } from "@noopolis/builder/presets.js";
import { applyDailyRoutines } from "@noopolis/builder/daily-routines.js";
import { readSource } from "./import.js";

async function projectFolder(t, project) {
  const folder = await mkdtemp(path.join(tmpdir(), "noopolis-transport-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const files = { ...projectFiles(project), "noopolis.json": JSON.stringify({ format: FORMAT, society: project }) };
  for (const [name, data] of Object.entries(files)) {
    await mkdir(path.join(folder, path.dirname(name)), { recursive: true });
    await writeFile(path.join(folder, name), data);
  }
  const worldName = JSON.parse(files["live-session.json"]).world;
  return { folder, files, world: parse(files[worldName]), worldPath: path.join(folder, worldName) };
}

test("a downloaded city stays editable when reopened, while a hand-edited native timetable stays authoritative", async t => {
  const city = canalMetropolis(1);
  city.liveSession.publicTransport = { buses: { count: 2 } };
  const { folder, world, worldPath } = await projectFolder(t, city);
  const loaded = (await readSource(folder)).society;
  assert.deepEqual(authoredTransportModes(loaded), {});
  assert.deepEqual(readPublicTransport(loaded), { buses: { count: 2 } });
  configurePublicTransport(loaded, { buses: { count: 1 }, rail: { mode: "tram" } }, editorTransitCapacity(loaded));
  const edited = projectFiles(loaded), run = parse(edited[JSON.parse(edited["live-session.json"]).world]);
  assert.deepEqual(Object.values(run.services).map(s => s.mode).sort(), ["bus", "tram"]);
  const busId = Object.keys(run.services).find(line => run.services[line].mode === "bus");
  assert.equal(Object.values(run.bodies).filter(body => body.service?.line === busId).length, 1);
  assert.equal(loaded.liveDecisions, undefined);
  const [id, line] = Object.entries(world.services)[0];
  line.stops[0].dwell_ticks += 5;
  await writeFile(worldPath, stringify(world));
  const authored = (await readSource(folder)).society;
  assert.deepEqual(authoredTransportModes(authored), { buses: { count: 2 } });
  installWorldPackage(authored, "rail-service");
  const withRail = parse(projectFiles(authored).Simfile);
  assert.deepEqual(withRail.services[id], line);
  assert.equal(Object.values(withRail.services).find(s => s.mode === "train")?.mode, "train");
});

test("a standalone city with no Spawnfile can reopen and keep native station edits", async t => {
  const project = blankProject("Empty rail city");
  installWorldPackage(project, "rail-service");
  const { folder, world, worldPath } = await projectFolder(t, project);
  assert.deepEqual(authoredTransportModes((await readSource(folder)).society), {});
  Object.values(world.services)[0].stops[0].dwell_ticks = 9;
  await writeFile(worldPath, stringify(world));
  assert.deepEqual(authoredTransportModes((await readSource(folder)).society), { rail: { mode: "train" } });
  await rm(path.join(folder, "noopolis.json"));
  const nativeOnly = (await readSource(folder)).society;
  assert.deepEqual(authoredTransportModes(nativeOnly), { rail: { mode: "train" } });
  assert.equal(Object.values(parse(projectFiles(nativeOnly).Simfile).services)[0].stops[0].dwell_ticks, 9);
});

test("a preview-only office can expand its roster, while a folder author's changed route or script survives", async t => {
  const project = projectFromTemplate(presets.find(p => p.id === "preset-news-desk"));
  const { folder, files, world, worldPath } = await projectFolder(t, project);
  assert.equal(files.Simfile, undefined);
  const reopened = (await readSource(folder)).society;
  assert.equal(reopened.worldFiles?.Simfile, undefined);
  assert.equal(reopened.liveDecisions, undefined);
  const newEditor = { ...structuredClone(reopened.people[0]), name: "New editor", id: "new-editor", trips: [] };
  reopened.people.push(newEditor);
  assert.equal(applyDailyRoutines(reopened, [newEditor]), 1);
  const expanded = projectFiles(reopened), nextWorld = parse(expanded["preview/Simfile"]);
  assert.equal(nextWorld.presence["new-editor"], reopened.rootGroupId);
  assert.ok(JSON.parse(expanded["browser-agents.json"]).decisions.some(row => row.agent === "new-editor"));

  const scripts = JSON.parse(files["browser-agents.json"]);
  scripts.decisions[0].tick += 1;
  await writeFile(path.join(folder, "browser-agents.json"), JSON.stringify(scripts));
  const handEdited = (await readSource(folder)).society;
  assert.deepEqual(handEdited.liveDecisions, scripts.decisions);
  assert.deepEqual(JSON.parse(projectFiles(handEdited)["browser-agents.json"]).decisions, scripts.decisions);
  await writeFile(path.join(folder, "browser-agents.json"), files["browser-agents.json"]);
  const route = Object.values(world.routes)[0];
  route.travel_ticks += 6;
  await writeFile(worldPath, stringify(world));
  const changed = (await readSource(folder)).society;
  assert.equal(Object.values(parse(projectFiles(changed).Simfile).routes)[0].travel_ticks, route.travel_ticks);
});
