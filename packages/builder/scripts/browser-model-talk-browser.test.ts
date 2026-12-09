// The floor for the smallest models, for real: coworkers on mechanical bodies with narrator voices, the narrator a
// tiny model installed in the browser. Once the city routine brings them to their workplace, they talk in its room,
// one line at a time, each answering the others. Needs the network and a GPU: NOOPOLIS_BROWSER_MODEL=1 or an engine.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { test } from "vitest";
import { driver, launchChromeProfile } from "./chrome-driver.ts";
import { inWorld } from "./in-world.ts";
import { ENGINES, installFromProviders, SHOTS, wantsEngine } from "./model-install-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

const LINES = 4;

for (const source of ENGINES) {
  test("narrators on a tiny " + source.engine + " model talk to each other at work", { skip: !driver || !wantsEngine(source.engine), timeout: 1_800_000 }, async (t) => {
    const { registryDocument } = await import("../src/simulation/catalog/index.ts");
    const project = validateSociety(registryDocument("skin/metropolis"));
    project.liveSession = { ...project.liveSession, speed: 30 };
    // Coworkers from different homes, so the only place they share is work.
    const homes = new Set(project.teams.filter((team) => team.groupType === "Household").map((team) => team.id));
    const homeOf = (id: string): string => project.people.find((person) => person.id === id)?.teamIds.find((team) => homes.has(team)) ?? id;
    const staff = (teamId: string): string[] => project.people.filter((person) => person.teamIds.includes(teamId)).map((person) => person.id)
      .filter((id, index, all) => all.findIndex((other) => homeOf(other) === homeOf(id)) === index);
    const office = project.teams.find((team) => team.groupType !== "Household" && team.groupType !== "Circle" && team.id !== project.rootGroupId && staff(team.id).length >= 3);
    assert.ok(office, "a workplace with three people from different homes");
    const coworkers = staff(office.id).slice(0, 3);
    const minds = Object.fromEntries(coworkers.map((id) => [id, { body: "mechanical", rules: "deterministic", voice: true }]));

    const profile = await mkdtemp(path.join(tmpdir(), "noopolis-talk-"));
    const browser = await launchChromeProfile(profile, { args: ["--enable-unsafe-webgpu"] });
    t.onTestFinished(async () => { await browser.close(); await rm(profile, { recursive: true, force: true }); });
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1280, height: 860 });
    const url = new URL("../dist/offline.html?page=canvas&project=" + project.id + "#world", import.meta.url);
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] }, {}, { ["noopolis-minds/" + project.id]: JSON.stringify(minds) });
    await page.locator(".orbit-pane[data-live-tick]").waitFor({ timeout: 90000 });
    await installFromProviders(page, source);
    await page.getByRole("button", { name: "Done" }).click();

    await page.getByRole("button", { name: "Open mind run" }).click();
    await page.getByRole("combobox", { name: "Default model" }).selectOption(source.provider + "/" + source.model);
    const started = Date.now();
    await page.getByRole("button", { name: "Start mind run" }).click();
    const said = page.locator("[data-mind-lines] li[data-kind='say']");
    await said.nth(LINES - 1).waitFor({ timeout: 900_000 }).catch(async (error: unknown) => {
      const lines = await page.locator("[data-mind-lines] li").allInnerTexts();
      throw Error(String(error) + " lines: " + JSON.stringify(lines.slice(-12)) + " note: " + await page.locator("form[aria-label='Mind run']").getAttribute("data-mind-note"));
    });
    const lines = await said.allInnerTexts();
    const narration = await page.locator("[data-mind-lines] li[data-kind='voice']").allInnerTexts();
    const speakers = new Set(lines.map((line) => line.split("\n")[0]));
    await writeFile(path.join(SHOTS, "browser-talk-" + source.engine + ".json"), JSON.stringify({ engine: source.engine, model: source.model, office: office.name, lines, narration, seconds: Math.round((Date.now() - started) / 1000) }, null, 2));
    await said.last().scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SHOTS, "browser-talk-" + source.engine + "-1280.png"), animations: "disabled" });
    assert.ok(speakers.size >= 2, JSON.stringify(lines));
    assert.ok(lines.every((line) => line.includes("says at " + office.name + ":")), JSON.stringify(lines));
    // Every line ends on a whole sentence or word, and none names the machinery.
    const spoken = (line: string): string => line.slice(line.indexOf("\u201c") + 1, line.lastIndexOf("\u201d"));
    assert.ok(lines.every((line) => /[.!?]$|\.\.\.$/.test(spoken(line)) || spoken(line).length < 150), JSON.stringify(lines));
    assert.ok([...lines, ...narration].every((line) => inWorld(spoken(line)) !== null), JSON.stringify([...lines, ...narration]));
  });
}
