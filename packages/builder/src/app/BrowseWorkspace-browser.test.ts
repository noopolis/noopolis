import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "vitest";
import { emptyWorkspace, STORAGE } from "@noopolis/model";
import { registryWorld } from "../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../scripts/chrome-driver.ts";

test("the home links keep the editor, and the project library searches and opens saved projects on a phone", { skip: !driver }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  // NOOPOLIS_DIST tests another build folder, as serveDist does.
  const dist = process.env["NOOPOLIS_DIST"];
  const home = (dist ? pathToFileURL(path.resolve(dist, "offline.html")) : new URL("../../dist/offline.html", import.meta.url)).href;
  await page.goto(home);
  const footer = page.locator(".v33h-footer");
  for (const [name, url] of [["Spawnfile", "https://spawnfile.com/"], ["Simfile", "https://simfile.org/"]] as const) {
    await page.context().route(url, (route) => route.fulfill({ body: name, contentType: "text/plain" }));
    const link = footer.getByRole("link", { name, exact: true });
    assert.equal(await link.getAttribute("href"), url);
    const opened = page.waitForEvent("popup");
    await link.click();
    const external = await opened;
    await external.waitForURL(url);
    assert.equal(await external.evaluate(() => window.opener === null), true);
    await external.close();
    assert.equal(page.url(), home);
  }
  assert.deepEqual(await footer.locator('a[target="_blank"]').evaluateAll((links: HTMLAnchorElement[]) => links.map(link => link.href)), [
    "https://github.com/orgs/noopolis/repositories", "https://spawnfile.com/", "https://simfile.org/", "https://moltnet.dev/",
  ]);
  assert.equal(await page.getByRole("complementary", { name: "Workspace sidebar" }).count(), 0, "no sidebar");
  await footer.getByRole("link", { name: "About", exact: true }).click();
  await page.getByRole("heading", { name: "About Noopolis" }).waitFor();
  assert.equal(await page.getByRole("complementary", { name: "Workspace sidebar" }).count(), 0, "About has no sidebar either");
  await page.getByRole("link", { name: "Noopolis home" }).click();
  await page.waitForURL(home);
  const saved = registryWorld("society/new-york-times-square"), other = { ...structuredClone(saved), id: "second-edition", name: "Second edition" };
  const data = { ...emptyWorkspace(), societies: [saved, other], active: saved.id };
  await page.evaluate(([key, value]) => localStorage.setItem(key, JSON.stringify(value)), [STORAGE, data] as const);
  await page.reload();
  await page.getByRole("button", { name: "Return to " + saved.name }).waitFor();
  await page.getByRole("button", { name: "View all ›" }).click();
  const library = page.getByRole("region", { name: "All simulations" });
  const search = library.getByRole("searchbox", { name: "Search saved projects" });
  assert.ok(await library.locator(".v33h-card").first().evaluate((el) => el === document.activeElement), "focus lands on the first card");
  await search.fill("Second");
  assert.equal(await library.locator(".v33h-saved").count(), 1);
  await search.fill("no match");
  await library.getByText("No saved project matches.").waitFor();
  await search.fill("");
  assert.equal(await library.locator(".v33h-saved").count(), 2);
  await page.setViewportSize({ width: 320, height: 740 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await search.fill("Second");
  await library.getByRole("button", { name: "Open " + other.name }).click();
  await page.waitForURL((url) => url.searchParams.get("page") === "canvas");
  assert.equal(new URL(page.url()).searchParams.get("project"), other.id);
  const otherTab = await context.newPage();
  await otherTab.goto(home);
  await otherTab.getByRole("button", { name: "Open " + saved.name }).click();
  await otherTab.waitForURL((url) => url.searchParams.get("project") === saved.id);
  await page.reload();
  assert.equal(new URL(page.url()).searchParams.get("project"), other.id);
});
