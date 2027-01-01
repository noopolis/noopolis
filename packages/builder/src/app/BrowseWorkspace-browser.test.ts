import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, STORAGE } from "@noopolis/model";
import { registryWorld } from "../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../scripts/chrome-driver.ts";
import { serveDist } from "../../scripts/static-site-driver.ts";

test("the landing restores the sidebar, ecosystem links, always-visible Our picks and mobile saved-projects drawer", { skip: !driver }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  // A web address, because Chrome on Linux opens some second tabs of a local file without what the first one saved.
  const site = await serveDist();
  t.onTestFinished(() => site.close());
  const home = site.origin;
  await page.goto(home);
  const footer = page.locator(".ecosystem-footer");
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
  assert.deepEqual(await footer.locator('a[target="_blank"]').evaluateAll((links: HTMLAnchorElement[]) => links.map((link) => link.href)), [
    "https://spawnfile.com/", "https://simfile.org/", "https://moltnet.dev/", "https://github.com/noopolis",
  ]);
  const sidebar = page.getByRole("complementary", { name: "Workspace sidebar" });
  await sidebar.waitFor({ state: "visible" });
  await sidebar.getByRole("link", { name: "About", exact: true }).click();
  await page.getByRole("heading", { name: "About Noopolis" }).waitFor();
  await sidebar.waitFor({ state: "visible" });
  await page.getByRole("link", { name: "Noopolis home" }).click();
  await page.waitForURL(home);

  // One small scene, because the landing only lists and opens what is saved: drawing a city starves the second tab of a
  // machine without a graphics card.
  const saved = registryWorld("society/scene-clank-and-slop"), other = { ...structuredClone(saved), id: "second-edition", name: "Second edition" };
  const data = { ...emptyWorkspace(), societies: [saved, other], active: saved.id };
  await page.evaluate(([key, value]) => localStorage.setItem(key, JSON.stringify(value)), [STORAGE, data] as const);
  await page.reload();
  // Saved state stays on landing, shows Our picks, lists saved projects in the sidebar, and has no Return button.
  await page.getByRole("heading", { name: "Welcome to Noopolis" }).waitFor();
  assert.equal(await page.locator(".our-picks .pick-card").count(), 4);
  assert.equal(await page.locator(".v33h-return").count(), 0);
  assert.equal(await page.locator("#saved-project-list .project-row").count(), 2);

  // Search modal filters saved projects and opens one on deliberate selection.
  await sidebar.getByRole("button", { name: "Search saved projects" }).click();
  const modal = page.getByRole("dialog", { name: "Search saved projects" });
  const search = modal.getByRole("searchbox", { name: "Search saved projects" });
  await search.fill("Second");
  assert.equal(await modal.locator(".project-row").count(), 1);
  await search.fill("no match");
  await modal.getByText("No matching projects.").waitFor();
  await modal.getByRole("button", { name: "Close search" }).click();
  await modal.waitFor({ state: "hidden" });

  // Mobile sidebar access via Open saved.
  await page.setViewportSize({ width: 320, height: 740 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await page.getByRole("button", { name: "Open saved", exact: true }).click();
  await page.locator("#project-sidebar.is-browsing #saved-project-list").waitFor({ state: "visible" });
  await page.locator("#saved-project-list .recent-project", { hasText: other.name }).click();
  await page.waitForURL((url) => url.pathname.startsWith("/canvas"));
  assert.equal(new URL(page.url()).searchParams.get("project"), other.id);

  const otherTab = await context.newPage();
  await otherTab.goto(home);
  await otherTab.locator("#saved-project-list .recent-project", { hasText: saved.name }).click();
  await otherTab.waitForURL((url) => url.searchParams.get("project") === saved.id);
  await page.reload();
  assert.equal(new URL(page.url()).searchParams.get("project"), other.id);
});
