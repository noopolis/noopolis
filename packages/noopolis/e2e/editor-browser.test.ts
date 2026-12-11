import assert from "node:assert/strict";
import { test } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { parse } from "yaml";
import type { Locator } from "playwright-core";
import { startNoopolis } from "../server/server.ts";
import type { Society } from "@noopolis/model";
import { closed, driver, launch } from "./browser.ts";
import { FORMAT, attachAsset, setAgentMind } from "@noopolis/model";
import { summitWorld } from "@noopolis/builder/summit";

interface Manifest { environment: { mcp_servers: { name: string }[] } }
const file = (archive: Record<string, Uint8Array>, name: string): string => {
  const data = archive[name];
  assert.ok(data, name + " is in the download");
  return strFromU8(data);
};
test("two views share selection and exports while keeping separate cameras on desktop and mobile", { skip: !driver }, async (t) => {
  const project = summitWorld("G7") as Society;
  const agent = project.people[0], teamIds = agent?.teamIds ?? [];
  const office = project.teams.find((g) => teamIds.includes(g.id)), second = project.teams.find((g) => !teamIds.includes(g.id));
  assert.ok(agent && office && second);
  teamIds.push(second.id);
  // The leaders are mechanical NPCs; this one runs on a model, so the export deploys it.
  setAgentMind(agent, { body: "llm" });
  attachAsset(project, office, { id: "office-kit", name: "Office calendar", kind: "toolset",
    connections: [{ name: "calendar", command: "/usr/local/bin/calendar", transport: "stdio", tools: ["list-events"] }] });
  // An imported project's own tools for local runs: every agent inherits them from the project.
  attachAsset(project, project, { id: "reader-kit", name: "Reader tools", kind: "toolset",
    connections: [{ name: "society-web", transport: "streamable_http", url: "http://society-web:8080/mcp", tools: ["search", "read"] }] });
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-builder-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  await writeFile(path.join(dir, "noopolis.json"), JSON.stringify({ format: FORMAT, society: project }));
  const { server, url } = await startNoopolis({ folder: dir });
  t.onTestFinished(() => closed(server));
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(url);
  await page.locator(".start-art").first().waitFor();
  assert.equal(await page.locator(".start-art:visible").count(), 1);
  assert.equal(await page.locator(".our-picks-grid .pick-card:visible img").count(), 4);
  assert.equal(await page.getByRole("link", { name: "Canvas", exact: true }).count(), 0);
  await page.goto(new URL("canvas", url).href);
  await page.getByRole("heading", { name: "Welcome to Noopolis" }).waitFor();
  assert.equal(await page.locator(".project-nameplate").count(), 0);
  await page.getByRole("button", { name: "Close saved projects" }).waitFor();
  await page.getByRole("button", { name: /^G7 world/ }).click();
  await page.waitForURL((href) => href.searchParams.get("project") === project.id);
  const mode = (name: string) => page.getByRole("group", { name: "Workspace view" }).getByRole("button", { name, exact: true });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const inspector = page.getByRole("complementary", { name: "Inspector", exact: true });
  const openTab = async (name: string): Promise<void> => {
    const tab = inspector.getByRole("tab", { name, exact: true });
    if (await tab.isVisible()) await tab.click();
    else {
      await inspector.getByRole("button", { name: "More inspector sections" }).click();
      await page.getByRole("menuitem", { name, exact: true }).click();
    }
  };
  const world = page.getByRole("region", { name: "World view" });
  const canvas = page.getByRole("region", { name: "Canvas view" });
  await world.locator("#orbit").waitFor();
  assert.equal(await mode("World").getAttribute("aria-pressed"), "true");
  const original = await page.locator("#orbit").elementHandle();
  await mode("Split").click();
  const zoom = (pane: Locator) => pane.locator("[data-zoom]").innerText();
  const initial = await zoom(world), fit2d = await zoom(canvas);
  await canvas.getByRole("button", { name: "Zoom in", exact: true }).click();
  const zoomed2d = await zoom(canvas);
  assert.notEqual(zoomed2d, fit2d);
  assert.equal(await zoom(world), initial);
  await world.getByRole("button", { name: "Zoom in", exact: true }).click();
  assert.notEqual(await zoom(world), initial);
  assert.equal(await zoom(canvas), zoomed2d);
  await canvas.locator(".cast-btn").first().click();
  assert.equal(await page.locator("#inspector").getAttribute("data-entity"), agent.id);
  assert.equal(await zoom(canvas), zoomed2d);
  assert.ok(await original?.evaluate((node) => node === document.querySelector("#orbit")));
  await world.getByRole("button", { name: "Project settings", exact: true }).click();
  assert.equal(await page.locator("#inspector").getAttribute("data-entity"), project.id);
  await openTab("Tools");
  await page.getByText("Reader tools", { exact: true }).waitFor();
  await openTab("Simulation");
  await page.locator('#inspector [data-action="world-package"][data-id="weather"]').click();
  await page.locator('#inspector [data-action="simulation-settings"]').click();
  await page.getByLabel("Tick interval").fill("2s");
  await button("Save simulation").click();
  await button("Close inspector").click();
  await world.getByLabel("Find a room").selectOption("japan/1");
  assert.match(await canvas.locator(".canvas-heading").innerText(), /Japan/);
  assert.equal(new URL(page.url()).hash, "#split");
  await page.reload();
  await world.locator("#orbit").waitFor();
  assert.equal(await mode("Split").getAttribute("aria-pressed"), "true");
  assert.match(await canvas.locator(".canvas-heading").innerText(), /Japan/);
  const download = page.waitForEvent("download");
  await button("Export").click();
  const archive = unzipSync(await readFile(await (await download).path()));
  const sim = parse(file(archive, "Simfile")) as { clock: { tick: string }; variables: Record<string, { scope: string }> };
  assert.equal(sim.clock.tick, "2s");
  assert.equal(sim.variables.temperature?.scope, "global");
  assert.ok(archive["preview/organization/teams/japan/TEAM.md"]);
  assert.ok(archive["checks/project.test.mjs"]);
  await page.getByRole("link", { name: "Agents", exact: true }).click();
  assert.equal(new URL(page.url()).pathname, "/agents");
  await page.getByRole("heading", { name: "Agents", exact: true }).waitFor();
  await page.getByLabel("Find an agent or role").fill(agent.name);
  assert.equal(await page.locator(".directory-card").count(), 1);
  await page.locator(".directory-card").click();
  await openTab("Look");
  assert.match(await inspector.innerText(), /Inherited from G7 world/);
  await page.getByLabel("Group tools for export").selectOption(second.id);
  assert.equal(await page.getByText("Office calendar", { exact: true }).count(), 0);
  const roleDownload = page.waitForEvent("download");
  await button("Export").click();
  const roleArchive = unzipSync(await readFile(await (await roleDownload).path()));
  const manifest = parse(file(roleArchive, "agents/" + agent.id + "/Spawnfile")) as Manifest;
  assert.deepEqual(manifest.environment.mcp_servers.map((server) => server.name), ["society-web"]);
  await page.goto(new URL("people.html?project=" + project.id, url).href);
  await page.getByRole("heading", { name: "Agents", exact: true }).waitFor();
  await page.getByRole("link", { name: "Project canvas" }).click();
  await canvas.locator(".viewport").waitFor();
  await mode("Canvas").click();
  assert.equal(await world.count(), 0);
  await mode("Split").click();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 780 });
    const a = await world.boundingBox(), b = await canvas.boundingBox();
    assert.ok(a && b && a.y + a.height <= b.y + 1 && b.height > 200);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }
  assert.deepEqual(errors, []);
});
