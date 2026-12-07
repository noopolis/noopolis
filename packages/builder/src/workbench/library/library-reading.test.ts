import { skins } from "../../worlds/contract/index.ts";
import { choosePlace } from "../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, STORAGE } from "@noopolis/model";
import { personalLibrary, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { launchChrome } from "../../../scripts/chrome-driver.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const offline = new URL("../../../dist/offline.html?page=library", import.meta.url).href;

// Runs in the page: the drawn extent of a cover image and how many colours it uses.
async function measureArt(img: Element): Promise<{ url: string; alt: string; colors: number; margins: number[] }> {
  if (!(img instanceof HTMLImageElement)) throw Error("Expected an image.");
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("No 2D context.");
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let left = canvas.width, right = 0, top = canvas.height, bottom = 0;
  const colors = new Set<number>();
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] ?? 0) < 128) continue;
    colors.add(((data[i] ?? 0) << 16) | ((data[i + 1] ?? 0) << 8) | (data[i + 2] ?? 0));
    const x = (i / 4) % canvas.width, y = Math.floor(i / 4 / canvas.width);
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  const margins = [left, canvas.width - 1 - right, top, canvas.height - 1 - bottom];
  return { url: img.currentSrc, alt: img.alt, colors: colors.size, margins };
}

test("each skin card opens its own interactive World renderer offline without a project", { skip: !driver }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 850 }, offline: true, reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(offline);
  await page.getByRole("button", { name: /Visual skins/ }).click();
  const saved = () => page.evaluate(key => localStorage.getItem(key), STORAGE);
  const before = await saved();
  const images = new Set<string>();
  for (const [index, skin] of skins.all.entries()) {
    if (index === 2) {
      await page.setViewportSize({ width: 320, height: 700 });
      await page.addStyleTag({ content: "html { font-size: 200% }" });
    }
    const card = page.getByRole("article", { name: skin.name, exact: true });
    const cover = card.locator(`[data-cover="${skin.id}"]`);
    assert.equal(await cover.count(), 1, skin.name);
    await cover.scrollIntoViewIfNeeded();
    const img = cover.getByRole("img", { name: new RegExp(skin.name) });
    const image = await img.evaluate(measureArt);
    assert.ok(image.colors > 40, skin.name);
    const [left = 0, right = 0, top = 0, bottom = 0] = image.margins;
    assert.ok(image.margins.every(n => n >= 5), skin.name);
    assert.ok(Math.abs(left - right) <= 5 && Math.abs(top - bottom) <= 5, skin.name);
    images.add(image.url);
    const preview = card.getByRole("button", { name: "Preview skin" });
    if (index === 0) {
      const bounds = await img.boundingBox();
      assert.ok(bounds, skin.name);
      await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    } else {
      await preview.focus();
      await page.keyboard.press("Enter");
    }
    const dialog = page.getByRole("dialog", { name: skin.name, exact: true });
    const world = dialog.locator(`.orbit-pane[data-skin="${skin.id}"]`);
    await world.waitFor();
    const space = world.locator(".orbit-space");
    assert.ok(((await space.boundingBox())?.height ?? 0) > 260, skin.name);
    assert.equal(await dialog.getByRole("button", { name: "Add node" }).count(), 0);
    const badge = dialog.locator("[data-zoom]");
    const zoom = await badge.innerText();
    await dialog.getByRole("button", { name: "Zoom in" }).click();
    assert.notEqual(await badge.innerText(), zoom, skin.name);
    await dialog.getByRole("button", { name: "Orbit", exact: true }).click();
    assert.equal(await space.getAttribute("data-mode"), "orbit");
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.keyboard.press("Escape");
    await page.waitForURL(offline);
    assert.ok(await preview.evaluate(el => el === document.activeElement));
  }
  assert.equal(images.size, skins.all.length);
  assert.equal(await saved(), before);
  assert.deepEqual(errors, []);
});

test("the City preview follows the same Jordaan resident between home and work", { skip: !driver }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, offline: true, reducedMotion: "reduce" });
  const address = new URL(offline);
  address.searchParams.set("skin", "city");
  await page.goto(address.href);
  const viewer = page.getByRole("dialog", { name: "City", exact: true });
  await viewer.locator('.orbit-pane[data-world-layer="meshes"]').waitFor();
  const summary = viewer.locator(".map-title p");
  assert.equal(await summary.innerText(), "8 homes · 2 schools · 5 workplaces · 1 park · 25 residents");
  await choosePlace(viewer, "home-van-dijk");
  await viewer.getByRole("button", { name: "Inspect Maarten van Dijk", exact: true }).click();
  await viewer.getByRole("status").getByText("Bank clerk").waitFor();
  const resident = viewer.locator(".city-resident.chosen");
  assert.equal(await resident.getAttribute("data-orbit-id"), "maarten-van-dijk");
  await viewer.getByRole("button", { name: "Herengracht Guild Bank", exact: true }).click();
  assert.match(await summary.innerText(), /\d+ agents · \d+ desks · \d+ floor/);
  assert.equal(await resident.getAttribute("data-orbit-id"), "maarten-van-dijk");
  await viewer.getByRole("button", { name: "Van Dijk household", exact: true }).click();
  assert.equal(await viewer.locator(".city-pane").getAttribute("data-city-scope"), "home-van-dijk");
  assert.equal(await resident.getAttribute("data-orbit-id"), "maarten-van-dijk");
  assert.equal(page.url(), address.href);
  await viewer.getByRole("button", { name: "Back to Library" }).click();
  await page.waitForURL(offline);
  const card = page.getByRole("article", { name: "City", exact: true });
  await card.getByRole("button", { name: /Preview skin/ }).click();
  await page.waitForURL(address.href);
  await page.goBack();
  await viewer.waitFor({ state: "detached" });
  await page.goForward();
  await viewer.waitFor();
  assert.equal(await viewer.locator(".city-pane").getAttribute("data-city-scope"), "amsterdam-jordaan");
  const stored = await page.evaluate(key => (JSON.parse(localStorage.getItem(key) ?? "null") as { societies?: unknown[] } | null)?.societies || [], STORAGE);
  assert.equal(stored.length, 0);
});

test("Library illustrations fit their cards and entries open independently at large text sizes", { skip: !driver }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, offline: true });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(offline);
  const first = page.locator(".library-grid article").first();
  const art = first.locator(".world-cover img");
  await art.waitFor();
  assert.ok(((await first.boundingBox())?.width ?? 0) >= 350);
  assert.equal(await first.locator("h2").evaluate(el => getComputedStyle(el).fontSize), "22px");
  assert.equal(await first.locator(".preset-info p").first().evaluate(el => getComputedStyle(el).fontSize), "16px");
  const { margins } = await art.evaluate(measureArt);
  assert.ok(margins.every(n => n >= 5));
  const [left = 0, right = 0, top = 0, bottom = 0] = margins;
  assert.ok(Math.abs(left - right) <= 2 && Math.abs(top - bottom) <= 2);
  const open = first.getByRole("button", { name: "View details" });
  await open.click();
  await page.getByRole("heading", { name: "Groups and agents" }).waitFor();
  await page.keyboard.press("Escape");
  assert.ok(await open.evaluate(el => el === document.activeElement));
  await page.setViewportSize({ width: 320, height: 690 });
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  const picker = page.getByLabel("Library category");
  await picker.selectOption("teams");
  const team = page.getByRole("article", { name: "News desk", exact: true });
  await team.locator(".chart-tie").getByText("Reports to").waitFor();
  assert.ok(await team.locator(".team-chart p").isVisible());
  assert.ok(await team.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await team.getByRole("button", { name: "View details" }).click();
  await page.getByRole("dialog").locator("summary").filter({ hasText: "Relationships" }).click();
  await page.getByRole("dialog").getByText("Pica-4 signs off", { exact: false }).waitFor();
  for (const element of [page.locator("html"), page.locator("main"), page.getByRole("dialog")]) {
    assert.ok(await element.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  }
  assert.deepEqual(errors, []);
});

test("standalone agents accept voice, memory and tool presets and survive editing, export and reload", { skip: !driver }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 420, height: 850 }, offline: true });
  const empty: LibraryWorkspace = { ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] };
  const snapshot = (): Promise<LibraryWorkspace> => page.evaluate(([key, fallback]: [string, LibraryWorkspace]) =>
    (JSON.parse(localStorage.getItem(key) ?? "null") as LibraryWorkspace | null) || fallback, [STORAGE, empty] as [string, LibraryWorkspace]);
  await page.goto(offline);
  await page.getByLabel("Library category").selectOption("agents");
  const builtIn = page.getByRole("article", { name: "Pica-4", exact: true });
  await builtIn.getByRole("button", { name: "View details" }).click();
  await page.getByRole("button", { name: "Customize in My library" }).click();
  const editor = page.getByRole("dialog");
  await editor.getByLabel("Call sign or name").fill("Daily Relay");
  await editor.getByRole("tab", { name: "Runtime" }).click();
  await editor.getByLabel("Runtime", { exact: true }).selectOption("daimon");
  await editor.getByRole("tab", { name: "Prompts" }).click();
  await editor.getByLabel(/AGENTS\.md/).fill("Check two local sources.");
  await editor.getByRole("tab", { name: "SOUL.md" }).click();
  await editor.getByLabel("Voice preset", { exact: true }).selectOption("careful-observer");
  await editor.locator(".preset-apply-row").filter({ has: page.getByLabel("Voice preset", { exact: true }) }).getByRole("button").click();
  await editor.getByRole("tab", { name: "MEMORY.md" }).click();
  await editor.getByLabel("Starting memory preset", { exact: true }).selectOption("field-notebook");
  await editor.locator(".preset-apply-row").filter({ has: page.getByLabel("Starting memory preset", { exact: true }) }).getByRole("button").click();
  await editor.getByRole("tab", { name: "Tools" }).click();
  await editor.getByRole("button", { name: /Reader tools/ }).click();
  await editor.getByRole("button", { name: "Save to My library" }).click();
  const card = page.getByRole("article", { name: "Daily Relay", exact: true });
  await card.waitFor();
  const stored = await snapshot();
  assert.equal(stored.societies.length, 0);
  const agent = stored.savedAgents[0]?.definition.agent;
  assert.ok(agent);
  assert.equal(agent.runtime, "daimon");
  assert.equal(agent.teamIds, undefined);
  assert.match(agent.soul ?? "", /firsthand/);
  assert.match(agent.seed ?? "", /timetable/);
  assert.deepEqual(agent.toolsets?.[0]?.connections[0]?.tools, ["search", "read"]);
  const entry = personalLibrary(stored, "Local agents").entries[0]?.definition;
  assert.equal(entry && "agent" in entry ? entry.agent.prompt : undefined, "Check two local sources.");
  await page.reload();
  await card.getByRole("button", { name: "View details" }).click();
  await page.getByRole("button", { name: "Edit agent" }).click();
  await editor.getByLabel("Role", { exact: true }).fill("Fact checker");
  await editor.getByRole("button", { name: "Save changes" }).click();
  await card.getByText("Fact checker").waitFor();
  assert.equal((await snapshot()).savedAgents.length, 1);
  await page.getByRole("button", { name: "New agent" }).click();
  await editor.getByLabel("Call sign or name").fill("Morning Relay");
  await editor.getByRole("button", { name: "Save to My library" }).click();
  await page.getByRole("article", { name: "Morning Relay" }).waitFor();
  await page.getByRole("button", { name: "Library source" }).click();
  await page.getByRole("menuitem", { name: "Noopolis library" }).click();
  await page.getByLabel("Library category").selectOption("agents");
  await builtIn.waitFor();
  assert.equal((await snapshot()).societies.length, 0);
});
