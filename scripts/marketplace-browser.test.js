import test from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { STORAGE } from "../src/model.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const exec = promisify(execFile);

test(
  "a PR containing only a new organization becomes an editable static Marketplace listing",
  { skip: !driver },
  async (t) => {
    const copy = await mkdtemp(path.join(os.tmpdir(), "noopolis-contribution-"));
    t.after(() => rm(copy, { recursive: true, force: true }));
    for (const name of ["package.json", "src", "server", "scripts", "harness", "styles", "marketplace"])
      await cp(path.join(root, name), path.join(copy, name), { recursive: true, verbatimSymlinks: true });
    await symlink(path.join(root, "node_modules"), path.join(copy, "node_modules"), "dir");
    const addition = path.join(copy, "marketplace/organizations/signal-desk");
    await mkdir(addition);
    await writeFile(
      path.join(addition, "Spawnfile"),
      [
        'spawnfile_version: "0.1"',
        "kind: team",
        "name: signal-desk",
        "description: Checks the district signal log.",
        "mode: hierarchical",
        "lead: prism",
        "members:",
        "  - id: prism",
        "    runtime: openclaw",
        "    workspace:",
        "      docs:",
        "        system: ./AGENT.md",
        "",
      ].join("\n"),
    );
    await writeFile(path.join(addition, "AGENT.md"), "Compare the two signal logs.\n");
    await exec(process.execPath, ["scripts/build.js"], {
      cwd: copy,
      env: { ...process.env, GITHUB_REPOSITORY: "example/noopolis", GITHUB_SERVER_URL: "https://github.com" },
    });
    const compiled = JSON.parse(await readFile(path.join(copy, "dist/marketplace.json"), "utf8"));
    assert.ok(compiled.organizationExamples.some((e) => e.slug === "signal-desk"));

    const { chromium } = await import(driver);
    const browser = await chromium.launch({ headless: true, channel: "chrome" });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 780 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(7000);
    const errors = [],
      requests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (/^https?:/.test(request.url())) requests.push(request.url());
    });
    await page.goto(pathToFileURL(path.join(copy, "dist/index.html")).href);
    await page.getByRole("link", { name: "Marketplace", exact: true }).click();
    await page.getByRole("heading", { name: "Marketplace" }).waitFor();
    await page.getByText("Submit an organization", { exact: true }).click();
    assert.equal(await page.getByText("marketplace/organizations/", { exact: true }).isVisible(), true);
    assert.equal(
      await page.getByRole("link", { name: "Open a pull request" }).getAttribute("href"),
      "https://github.com/example/noopolis/compare",
    );
    await page.getByRole("searchbox", { name: "Search organizations" }).fill("signal-desk");
    const listing = page.getByRole("article", { name: "signal-desk" });
    await listing.getByRole("button", { name: "Create organization" }).click();
    await page.locator('[data-skin="building"]').waitFor();
    const saved = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORAGE);
    const org = (await saved()).societies[0];
    assert.equal(org.people[0].instructions, "Compare the two signal logs.\n");
    assert.equal(org.teams[0].leadId, org.people[0].id);
    await page.getByRole("link", { name: "Marketplace", exact: true }).click();
    await page
      .getByRole("article", { name: "signal-desk" })
      .getByRole("button", { name: "Add to canvas" })
      .click();
    await page.waitForURL((url) => url.searchParams.get("page") === "canvas");
    const nested = (await saved()).societies[0];
    assert.equal(nested.people.length, 2);
    assert.equal(nested.teams.find((team) => team.parentId)?.parentId, org.rootGroupId);
    assert.notEqual(nested.people[0].id, nested.people[1].id);
    await page.reload();
    assert.deepEqual((await saved()).societies[0].people, nested.people);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
  },
);
