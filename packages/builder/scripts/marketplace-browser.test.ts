import { test, type TestContext } from "vitest";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { STORAGE } from "@noopolis/model";
import { launchChrome } from "./chrome-driver.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const repo = path.resolve(root, "../..");
const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const exec = promisify(execFile);

interface Workspace {
  societies: { rootGroupId: string; people: { id: string; instructions: string }[]; teams: { leadId?: string; parentId?: string }[] }[];
}

async function checkout(t: TestContext): Promise<string> {
  const base = await realpath(await mkdtemp(path.join(os.tmpdir(), "noopolis-app-")));
  t.onTestFinished(() => rm(base, { recursive: true, force: true }));
  // The build embeds the CLI's export harness files, so the copy carries them as data. It bundles the mind worker
  // from scripts/, whose tsconfig extends the base config and references the model, builder and repo scripts ones.
  const parts = ["package.json", "tsconfig.base.json", "THIRD_PARTY.md", "docs/GNM-LICENSE.txt", "scripts/tsconfig.json", "packages/model/tsconfig.json", "packages/ui/tsconfig.json", "packages/registry", "packages/noopolis/exports",
    ...["package.json", "tsconfig.json", "index.html", "vite.config.ts", "public", "src", "scripts", "styles"].map((name) => "packages/builder/" + name)];
  for (const name of parts)
    await cp(path.join(repo, name), path.join(base, name), { recursive: true, verbatimSymlinks: true });
  await symlink(path.join(repo, "node_modules"), path.join(base, "node_modules"), "dir");
  await symlink(path.join(repo, "packages/builder/node_modules"), path.join(base, "packages/builder/node_modules"), "dir");
  return path.join(base, "packages/builder");
}

test(
  "a checked-in official organization becomes an editable static library listing",
  { skip: !driver },
  async (t) => {
    if (!driver) return;
    const copy = await checkout(t);
    const addition = path.join(copy, "../registry/organizations/signal-desk/source");
    await mkdir(addition, { recursive: true });
    await writeFile(path.join(addition, "../entry.json"), JSON.stringify({
      kind: "organization", slug: "signal-desk", name: "Signal desk", description: "Checks the district signal log.",
      version: "0.1.0", order: 90, tags: [], skin: "skin/building", source: "source",
    }));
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
    // Run Vite itself: a package manager would relink the borrowed node_modules into this copy.
    await exec(process.execPath, [path.join(repo, "packages/builder/node_modules/vite/bin/vite.js"), "build"], {
      cwd: copy,
      env: { ...process.env, GITHUB_REPOSITORY: "example/noopolis", GITHUB_SERVER_URL: "https://github.com" },
    });
    const compiled = JSON.parse(await readFile(path.join(copy, "dist/marketplace.json"), "utf8")) as { organizationExamples: { slug: string }[] };
    assert.ok(compiled.organizationExamples.some((e) => e.slug === "signal-desk"));

    const browser = await launchChrome();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 780 }, reducedMotion: "reduce" });
    const errors: string[] = [],
      requests: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (/^https?:/.test(request.url())) requests.push(request.url());
    });
    await page.goto(pathToFileURL(path.join(copy, "dist/offline.html")).href);
    await page.getByRole("link", { name: "Library", exact: true }).click();
    await page.getByRole("navigation", { name: "Library categories" }).waitFor();
    // Importing a library sits in the Library source menu.
    await page.getByRole("button", { name: "Library source" }).click();
    await page.getByRole("menuitem", { name: "Import library…", exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("menu", { name: "Library source" }).waitFor({ state: "hidden" });
    assert.equal(await page.getByRole("link", { name: "Open a pull request" }).count(), 0);
    await page.getByLabel("Library category").selectOption("organizations");
    await page.getByRole("searchbox", { name: "Search organizations" }).fill("signal-desk");
    const listing = page.getByRole("article", { name: "signal-desk" });
    await listing.getByRole("button", { name: "Create organization" }).click();
    await page.locator('[data-skin="building"]').waitFor();
    const saved = () => page.evaluate((key: string) => JSON.parse(localStorage.getItem(key) ?? "null") as Workspace, STORAGE as string);
    const org = (await saved()).societies[0];
    assert.ok(org);
    assert.equal(org.people[0]?.instructions, "Compare the two signal logs.\n");
    assert.equal(org.teams[0]?.leadId, org.people[0]?.id);
    await page.locator(".v33-project-trigger").click();
    await page.getByRole("menuitem", { name: /^Library/ }).click();
    await page.getByLabel("Library category").selectOption("organizations");
    await page.getByRole("searchbox", { name: "Search organizations" }).fill("signal-desk");
    await page
      .getByRole("article", { name: "signal-desk" })
      .getByRole("button", { name: "Add", exact: true })
      .click();
    await page.waitForURL((url) => url.searchParams.get("page") === "canvas");
    const nested = (await saved()).societies[0];
    assert.ok(nested);
    assert.equal(nested.people.length, 2);
    assert.equal(nested.teams.find((team) => team.parentId)?.parentId, org.rootGroupId);
    assert.notEqual(nested.people[0]?.id, nested.people[1]?.id);
    await page.reload();
    assert.deepEqual((await saved()).societies[0]?.people, nested.people);
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
  },
);
