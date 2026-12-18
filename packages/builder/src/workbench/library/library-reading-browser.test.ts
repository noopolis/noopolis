import { skins } from "../../worlds/contract/index.ts";
import { choosePlace } from "../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, STORAGE } from "@noopolis/model";
import { catalog, personalLibrary, skinCoverId, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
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
  await page.getByRole("button", { name: /^Worlds\b/ }).click();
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
    const img = cover.getByRole("img", { name: new RegExp(skin.name.replace(/[()]/g, "\\$&")) });
    const image = await img.evaluate(measureArt);
    assert.ok(image.colors > 40, skin.name);
    // A committed capture fills its frame; a drawn thumbnail sits centred with a margin.
    const coverId = skinCoverId(skin.id);
    assert.equal(await cover.getAttribute("data-cover-source"), coverId ? "capture" : "drawn", skin.name);
    if (coverId) {
      assert.ok(image.url.endsWith("/covers/" + coverId + ".avif"), skin.name);
      assert.deepEqual(image.margins, [0, 0, 0, 0], skin.name);
    } else {
      const [left = 0, right = 0, top = 0, bottom = 0] = image.margins;
      assert.ok(image.margins.every(n => n >= 5), skin.name);
      assert.ok(Math.abs(left - right) <= 5 && Math.abs(top - bottom) <= 5, skin.name);
    }
    images.add(image.url);
    const preview = card.getByRole("button", { name: "Preview " + skin.name, exact: true });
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
    assert.equal(await dialog.getByRole("button", { name: "Add", exact: true }).count(), 0);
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

test("the City preview follows the same resident between home and work", { skip: !driver }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, offline: true, reducedMotion: "reduce" });
  const address = new URL(offline);
  address.searchParams.set("skin", "city");
  await page.goto(address.href);
  const viewer = page.getByRole("dialog", { name: "City", exact: true });
  await viewer.locator('.orbit-pane[data-world-layer="meshes"]').waitFor();
  const summary = viewer.locator(".map-title p");
  assert.equal(await summary.innerText(), "20 homes · 4 schools · 9 workplaces · 4 parks · 56 residents");
  await choosePlace(viewer, "home-1");
  await viewer.getByRole("button", { name: "Inspect Nora Lin", exact: true }).click();
  await viewer.getByRole("status").getByText("Printer").waitFor();
  const resident = viewer.locator(".city-resident.chosen");
  assert.equal(await resident.getAttribute("data-orbit-id"), "nora-lin");
  // An open interior hides the other buildings: step back to the quarter to open the workplace, and again for home.
  // Building signs let the map take pointer input, so they open from the keyboard. Leaving a place clears the
  // selection; the same resident has a desk at work and a bed at home.
  const quarter = viewer.getByRole("button", { name: "Back to North", exact: true });
  const nora = viewer.getByRole("button", { name: "Inspect Nora Lin", exact: true });
  await quarter.click();
  await viewer.getByRole("button", { name: "Open North Printshop", exact: true }).press("Enter");
  await viewer.locator('.city-pane[data-city-scope="north-press"]').waitFor();
  assert.match(await summary.innerText(), /\d+ agents · \d+ desks · \d+ floor/);
  await nora.click();
  await viewer.getByRole("status").getByText("Printer").waitFor();
  assert.equal(await resident.getAttribute("data-orbit-id"), "nora-lin");
  await quarter.click();
  await viewer.getByRole("button", { name: "Open Household 1", exact: true }).press("Enter");
  await viewer.locator('.city-pane[data-city-scope="home-1"]').waitFor();
  await nora.click();
  assert.equal(await resident.getAttribute("data-orbit-id"), "nora-lin");
  assert.equal(page.url(), address.href);
  await viewer.getByRole("button", { name: "Back to Library" }).click();
  await page.waitForURL(offline);
  const card = page.getByRole("article", { name: "City", exact: true });
  await card.getByRole("button", { name: "Preview City", exact: true }).click();
  await page.waitForURL(address.href);
  await page.goBack();
  await viewer.waitFor({ state: "detached" });
  await page.goForward();
  await viewer.waitFor();
  assert.equal(await viewer.locator(".city-pane").getAttribute("data-city-scope"), "city-grid");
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
  assert.equal(await first.locator("h2").evaluate(el => getComputedStyle(el).fontSize), "16px");
  assert.equal(await first.locator(".preset-info p").first().evaluate(el => getComputedStyle(el).fontSize), "14px");
  // Built-in entries show their committed capture, which fills the frame.
  assert.equal(await first.locator(".world-cover").getAttribute("data-cover-source"), "capture");
  const { url, margins } = await art.evaluate(measureArt);
  assert.match(url, /\/covers\/[^/]+\.avif$/);
  assert.deepEqual(margins, [0, 0, 0, 0]);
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
  // A built-in team shows its committed capture instead of a drawn team chart.
  await team.locator('.world-cover[data-cover-source="capture"]').getByRole("img", { name: "News desk", exact: true }).waitFor();
  assert.ok(await team.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await team.getByRole("button", { name: "View details" }).click();
  await page.getByRole("dialog").locator("summary").filter({ hasText: "Relationships" }).click();
  await page.getByRole("dialog").getByText("Pica-4 signs off", { exact: false }).waitFor();
  for (const element of [page.locator("html"), page.locator("main"), page.getByRole("dialog")]) {
    assert.ok(await element.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  }
  assert.deepEqual(errors, []);
});

test("standalone agents accept voice and memory presets and survive editing, export and reload", { skip: !driver }, async (t) => {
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
  await editor.getByLabel("Voice preset", { exact: true }).selectOption("field-reporter");
  await editor.locator(".preset-apply-row").filter({ has: page.getByLabel("Voice preset", { exact: true }) }).getByRole("button").click();
  await editor.getByRole("tab", { name: "MEMORY.md" }).click();
  await editor.getByLabel("Starting memory preset", { exact: true }).selectOption("field-notebook");
  await editor.locator(".preset-apply-row").filter({ has: page.getByLabel("Starting memory preset", { exact: true }) }).getByRole("button").click();
  assert.equal(await editor.getByRole("tab", { name: "Tools" }).count(), 0, "networks belong to places");
  await editor.getByRole("button", { name: "Save to My library" }).click();
  const card = page.getByRole("article", { name: "Daily Relay", exact: true });
  await card.waitFor();
  const stored = await snapshot();
  assert.equal(stored.societies.length, 0);
  const agent = stored.savedAgents[0]?.definition.agent;
  assert.ok(agent);
  assert.equal(agent.runtime, "daimon");
  assert.equal(agent.teamIds, undefined);
  const presets = catalog(stored);
  assert.ok(agent.soul && agent.seed);
  assert.equal(agent.soul, presets.find(preset => preset.id === "field-reporter")?.text);
  assert.equal(agent.seed, presets.find(preset => preset.id === "field-notebook")?.text);
  assert.equal(agent.toolsets, undefined);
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
