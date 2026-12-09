import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parse, stringify } from "yaml";
import { blankProject, projectFromTemplate, presets } from "../catalog/index.ts";
import { metropolisGrid } from "../cities/index.ts";
import { test, type TestContext } from "vitest";
import { FORMAT, authoredTransportModes, configurePublicTransport, readPublicTransport, type ProjectFiles, type Society } from "@noopolis/model";
import { readSource } from "@noopolis/model/folder";
import { editorTransitCapacity, installWorldPackage, applyDailyRoutines } from "../world/index.ts";
import { liveSessionFiles } from "../live/index.ts";
import { projectFiles } from "../export/io.ts";

function text(files: ProjectFiles, name: string): string {
  const value = files[name];
  assert.ok(typeof value === "string", "Expected the text file " + name);
  return value;
}
async function reopen(folder: string): Promise<Society> {
  const { society } = await readSource(folder, liveSessionFiles);
  assert.ok(society, "Expected a design in " + folder);
  return society;
}
const runWorld = (files: ProjectFiles) => parse(text(files, JSON.parse(text(files, "live-session.json")).world));

async function projectFolder(t: TestContext, project: Society) {
  const folder = await mkdtemp(path.join(tmpdir(), "noopolis-transport-"));
  t.onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const files: ProjectFiles = { ...projectFiles(project), "noopolis.json": JSON.stringify({ format: FORMAT, society: project }) };
  for (const [name, data] of Object.entries(files)) {
    await mkdir(path.join(folder, path.dirname(name)), { recursive: true });
    await writeFile(path.join(folder, name), data);
  }
  const worldName: string = JSON.parse(text(files, "live-session.json")).world;
  return { folder, files, world: parse(text(files, worldName)), worldPath: path.join(folder, worldName) };
}

test("a downloaded city stays editable when reopened, while a hand-edited native timetable stays authoritative", async t => {
  const city: Society = metropolisGrid(1);
  city.liveSession = { ...city.liveSession, publicTransport: { buses: { count: 2 } } };
  const { folder, world, worldPath } = await projectFolder(t, city);
  const loaded = await reopen(folder);
  assert.deepEqual(authoredTransportModes(loaded), {});
  assert.deepEqual(readPublicTransport(loaded), { buses: { count: 2 } });
  configurePublicTransport(loaded, { buses: { count: 1 }, rail: { mode: "tram" } }, editorTransitCapacity(loaded));
  const run = runWorld(projectFiles(loaded));
  const services: Record<string, { mode: string }> = run.services, bodies: { service?: { line: string } }[] = Object.values(run.bodies);
  assert.deepEqual(Object.values(services).map(s => s.mode).sort(), ["bus", "tram"]);
  const busId = Object.keys(services).find(line => services[line]?.mode === "bus");
  assert.equal(bodies.filter(body => body.service?.line === busId).length, 1);
  assert.equal(loaded.liveDecisions, undefined);
  const [id, line] = Object.entries(world.services as Record<string, { stops: { dwell_ticks: number }[] }>)[0] ?? [];
  assert.ok(id && line?.stops[0]);
  line.stops[0].dwell_ticks += 5;
  await writeFile(worldPath, stringify(world));
  const authored = await reopen(folder);
  assert.deepEqual(authoredTransportModes(authored), { buses: { count: 2 } });
  installWorldPackage(authored, "rail-service");
  const railServices: Record<string, { mode: string }> = parse(text(projectFiles(authored), "Simfile")).services;
  assert.deepEqual(railServices[id], line);
  assert.equal(Object.values(railServices).find(s => s.mode === "train")?.mode, "train");
});

test("a standalone city with no Spawnfile can reopen and keep native station edits", async t => {
  const project = blankProject("Empty rail city");
  installWorldPackage(project, "rail-service");
  const { folder, world, worldPath } = await projectFolder(t, project);
  assert.deepEqual(authoredTransportModes(await reopen(folder)), {});
  const [service] = Object.values(world.services as Record<string, { stops: { dwell_ticks: number }[] }>);
  assert.ok(service?.stops[0]);
  service.stops[0].dwell_ticks = 9;
  await writeFile(worldPath, stringify(world));
  assert.deepEqual(authoredTransportModes(await reopen(folder)), { rail: { mode: "train" } });
  await rm(path.join(folder, "noopolis.json"));
  const nativeOnly = await reopen(folder);
  assert.deepEqual(authoredTransportModes(nativeOnly), { rail: { mode: "train" } });
  const [reread] = Object.values(parse(text(projectFiles(nativeOnly), "Simfile")).services as Record<string, { stops: { dwell_ticks: number }[] }>);
  assert.equal(reread?.stops[0]?.dwell_ticks, 9);
});

test("a preview-only office can expand its roster, while a folder author's changed route or script survives", async t => {
  // The news desk laid out as a plain office building (the preset itself sits in Le Monde on the Paris map, whose
  // walks are a navigation network rather than routes).
  const project: Society = { ...projectFromTemplate(presets().find((p: { id: string }) => p.id === "preset-news-desk")),
    sceneRenderer: "building", worldLayout: "building" };
  const { folder, files, world, worldPath } = await projectFolder(t, project);
  assert.equal(files.Simfile, undefined);
  const reopened = await reopen(folder);
  assert.equal(reopened.worldFiles?.Simfile, undefined);
  assert.equal(reopened.liveDecisions, undefined);
  const first = reopened.people[0];
  assert.ok(first);
  const newEditor = { ...structuredClone(first), name: "New editor", id: "new-editor", trips: [] };
  reopened.people.push(newEditor);
  assert.equal(applyDailyRoutines(reopened, [newEditor]), 1);
  const expanded = projectFiles(reopened), nextWorld = parse(text(expanded, "preview/Simfile"));
  assert.equal(nextWorld.presence["new-editor"], reopened.rootGroupId);
  assert.ok(JSON.parse(text(expanded, "browser-agents.json")).decisions.some((row: { agent: string }) => row.agent === "new-editor"));

  const scripts = JSON.parse(text(files, "browser-agents.json"));
  scripts.decisions[0].tick += 1;
  await writeFile(path.join(folder, "browser-agents.json"), JSON.stringify(scripts));
  const handEdited = await reopen(folder);
  assert.deepEqual(handEdited.liveDecisions, scripts.decisions);
  assert.deepEqual(JSON.parse(text(projectFiles(handEdited), "browser-agents.json")).decisions, scripts.decisions);
  await writeFile(path.join(folder, "browser-agents.json"), text(files, "browser-agents.json"));
  const [route] = Object.values(world.routes as Record<string, { travel_ticks: number }>);
  assert.ok(route);
  route.travel_ticks += 6;
  await writeFile(worldPath, stringify(world));
  const changed = await reopen(folder);
  const [changedRoute] = Object.values(parse(text(projectFiles(changed), "Simfile")).routes as Record<string, { travel_ticks: number }>);
  assert.equal(changedRoute?.travel_ticks, route.travel_ticks);
});
