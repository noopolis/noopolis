import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { test } from "vitest";
import { emptyWorkspace, readDesign } from "@noopolis/model";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";
import { painted } from "../../../scripts/time-driver.ts";

const link = process.env["NOOPOLIS_SCENE_LINK"];
const proof = process.env["NOOPOLIS_SCENE_PROOF"];
const example = new URL("../../../../../skills/noopolis-simulation/references/supermarket.noopolis.json", import.meta.url);

test("grocer draws its real queue, sells out and seals the run in the sidebar", { skip: !driver, timeout: 100000 }, async t => {
  const project = readDesign(await readFile(example, "utf8"));
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce", offline: !link });
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  if (proof) await mkdir(proof, { recursive: true });
  const save = async (name: string) => {
    if (proof) await page.screenshot({ path: proof + "/" + name + ".png" });
  };
  try {
    const url = new URL("../../../dist/offline.html?page=canvas&project=" + project.id + "&place=grocer#world", import.meta.url);
    if (link) await page.goto(link);
    else await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
    const pane = page.locator(".scene-counters");
    const play = page.getByRole("button", { name: "Play live simulation" });
    await page.locator('[data-scene-tick="0"]').waitFor();
    await play.waitFor();
    await painted(page);
    await play.click();
    await page.locator('.live-dock[data-live-tick="3"]').waitFor();
    await page.getByRole("button", { name: "Pause live simulation" }).click();
    await painted(page);
    const count = (id: string) => pane.locator('[data-counter="' + id + '"]').innerText();
    assert.equal(await count("bread"), "0");
    assert.equal(await count("line"), "4");
    await page.locator('canvas[data-queue-visitors="4"]').waitFor();
    assert.equal(await pane.locator("time").innerText(), "09:01");
    await save("peak");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await play.click();
    const timing = await page.evaluate(() => new Promise<number[]>(resolve => {
      const stamps: number[] = [];
      function sample(now: number) {
        stamps.push(now);
        if (now - (stamps[0] ?? now) < 2800) requestAnimationFrame(sample);
        else resolve(stamps);
      }
      requestAnimationFrame(sample);
    }));
    if (proof) await writeFile(proof + "/frames.json", JSON.stringify(timing));
    await page.locator('[data-scene-tick="6"]').waitFor();
    await play.waitFor();
    await page.locator('canvas[data-queue-visitors="0"]').waitFor();
    assert.equal(await count("line"), "0");
    assert.equal(await count("bread"), "2");
    assert.equal(await count("sold"), "10");
    assert.equal(await count("stockouts"), "1");
    assert.equal(await pane.locator('[data-passed="true"]').count(), 3);
    await painted(page);
    assert.equal(await pane.locator("time").innerText(), "09:04");
    await save("after");
    await page.getByRole("button", { name: "Show session activity" }).click();
    await page.getByRole("tab", { name: "Systems", exact: true }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download session" }).click();
    const run = await download;
    if (proof) await run.saveAs(proof + "/browser.zip");
    assert.equal(await run.failure(), null);
    assert.deepEqual(errors, []);
  } catch (error) {
    await save("problem");
    if (proof) await writeFile(proof + "/problem.txt", JSON.stringify({ errors, text: await page.locator("body").innerText() }));
    throw error;
  }
});
