// The noopolis-simulation skill's promises about a finished folder, in headless Chrome over the built CLI:
// the reopen command it returns brings the same scene back after the launcher stops, in a fresh browser profile, and
// the editor's Export ZIP holds exactly the files `noopolis compile` writes for the same revision.
// The folder is the agent smoke run's (NOOPOLIS_SMOKE_DIR, holding smoke.json) or the skill's example design.
import assert from "node:assert/strict";
import { test } from "vitest";
import { existsSync } from "node:fs";
import { copyFile, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { unzipSync } from "fflate";
import { CLI, effectiveSociety, planEvent, reopenCommand, startLauncher } from "../scripts/check-simulation.ts";
import { runInBrowser, type Run } from "../scripts/simulation-browser.ts";
import { judge } from "../scripts/simulation-verdict.ts";
import { driver, launch } from "./browser.ts";

const example = fileURLToPath(new URL("../../../skills/noopolis-simulation/references/example.noopolis.json", import.meta.url));
const built = existsSync(CLI);
// What the request asks for: these residents applauding at 21:00 (the check frames the event two minutes in).
const asked = { people: ["mara", "julian", "ines"], act: "applaud", clock: /^21:0[0-4]$/u };

/** The smoke run's folder and the reopen command the agent returned, or the example design in a fresh folder. */
async function scene(t: { onTestFinished: (fn: () => Promise<void>) => void }): Promise<{ folder: string; reopen: string }> {
  const smoke = process.env["NOOPOLIS_SMOKE_DIR"];
  if (smoke) {
    const summary = JSON.parse(await readFile(path.join(smoke, "smoke.json"), "utf8")) as { folder?: string; reopen?: { command: string } | null };
    assert.ok(summary.folder && summary.reopen, "the smoke run returned a folder and a reopen command");
    return { folder: summary.folder, reopen: summary.reopen.command };
  }
  const folder = await mkdtemp(path.join(tmpdir(), "noopolis-skill-"));
  t.onTestFinished(() => rm(folder, { recursive: true, force: true }));
  await copyFile(example, path.join(folder, "noopolis.json"));
  return { folder, reopen: reopenCommand(folder) };
}

async function play(reopen: string, folder: string, out: string): Promise<{ run: Run; link: string }> {
  const society = effectiveSociety(folder), plan = planEvent(society, {});
  const launcher = await startLauncher(reopen, 60_000), browser = await launch();
  try {
    const run = await runInBrowser(browser, { link: launcher.link, projectId: society.id, residents: society.people.length, out, timeoutMs: 240_000, ...plan });
    return { run, link: launcher.link };
  } finally {
    await browser.close();
    await launcher.stop();
  }
}

test("the returned command reopens the same applause after the launcher stops, in a fresh profile", { skip: !driver || !built, timeout: 600_000 }, async (t) => {
  const { folder, reopen } = await scene(t);
  const out = await mkdtemp(path.join(tmpdir(), "noopolis-skill-proof-"));
  t.onTestFinished(() => rm(out, { recursive: true, force: true }));
  const first = await play(reopen, folder, path.join(out, "first"));
  // The launcher is gone: its port refuses connections before the scene is reopened.
  await assert.rejects(fetch(first.link), "the stopped launcher no longer answers");
  const second = await play(reopen, folder, path.join(out, "second"));
  for (const check of judge(second.run.evidence)) assert.ok(check.pass, `${check.name}: ${check.detail}`);
  const { samples, ticks } = second.run.evidence;
  assert.deepEqual(samples.during, first.run.evidence.samples.during, "the same residents do the same thing at the event");
  assert.deepEqual(ticks.clocks, first.run.evidence.ticks.clocks, "at the same times");
  assert.match(ticks.clocks[1] ?? "", asked.clock, "the event frame is at 21:00");
  for (const person of asked.people) assert.equal(samples.during[person], asked.act, `${person} applauds at ${ticks.clocks[1] ?? ""}`);
});

test("the editor's Export ZIP and noopolis compile write the same bytes for the same revision", { skip: !driver || !built, timeout: 600_000 }, async (t) => {
  const { folder, reopen } = await scene(t);
  const out = await mkdtemp(path.join(tmpdir(), "noopolis-skill-compile-"));
  t.onTestFinished(() => rm(out, { recursive: true, force: true }));
  const launcher = await startLauncher(reopen, 60_000);
  t.onTestFinished(() => launcher.stop());
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, reducedMotion: "reduce" });
  // The canvas view never draws the street, so its city map is not loaded unless Export waits for it.
  const canvasOnly = new URL(launcher.link);
  canvasOnly.hash = "canvas";
  await page.goto(canvasOnly.href);
  const exportButton = page.getByRole("button", { name: "Export", exact: true });
  await exportButton.waitFor();
  const download = page.waitForEvent("download");
  await exportButton.click();
  const archive = unzipSync(await readFile(await (await download).path()));
  const compile = spawnSync(process.execPath, [CLI, "compile", folder, "--out", out], { encoding: "utf8" });
  assert.equal(compile.status, 0, compile.stdout + compile.stderr);
  const written = async (dir: string, prefix = ""): Promise<string[]> => (await readdir(path.join(dir, prefix), { withFileTypes: true }))
    .reduce<Promise<string[]>>(async (all, e) => [...await all, ...e.isDirectory() ? await written(dir, `${prefix}${e.name}/`) : [prefix + e.name]], Promise.resolve([]));
  const names = (await written(out)).sort(), zippedNames = Object.keys(archive).filter((n) => !n.endsWith("/")).sort();
  assert.deepEqual(zippedNames, names);
  for (const name of names) {
    const zipped = Buffer.from(archive[name] ?? []), compiled = await readFile(path.join(out, name));
    if (zipped.equals(compiled)) continue;
    const zippedText = zipped.toString("utf8"), compiledText = compiled.toString("utf8");
    let at = 0;
    while (at < zippedText.length && zippedText[at] === compiledText[at]) at++;
    const near = (text: string): string => JSON.stringify(text.slice(Math.max(0, at - 80), at + 80));
    assert.fail(`${name} differs at ${at}: export ${near(zippedText)} compile ${near(compiledText)}`);
  }
});
