import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { parse, stringify } from "yaml";
import { canalMetropolis } from "../src/canal-ward.js";
import { FORMAT } from "../src/model.js";
import { blankProject } from "../src/projects.js";
import { authoredTransportModes, configurePublicTransport, readPublicTransport } from "../src/public-transport.js";
import { editorTransitCapacity, installWorldPackage } from "../src/simulation.js";
import { projectFiles } from "../src/spawnfile.js";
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
