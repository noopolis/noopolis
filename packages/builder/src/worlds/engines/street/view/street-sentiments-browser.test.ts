// Guards floating agent sentiment speech bubbles in Amsterdam: default-on VIEW toggle,
// crowd LOD hiding at overview zoom, named-only bubbles matching real vitals at a known tick,
// zero overlap with followed agent labels or vitals badges, and clean toggle hide/restore.
import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { evaluateSentiment } from "../../../core/index.ts";
import { driver, launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { painted } from "../../../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../../../scripts/workspace-driver.ts";

interface Box { x: number; y: number; width: number; height: number }
function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function parseVitalsTitle(title: string): { energy: number; hunger: number; social: number; mood: number; budget?: number } | null {
  const e = title.match(/Energy (\d+)%/);
  const h = title.match(/Hunger (\d+)%/);
  const s = title.match(/Social (\d+)%/);
  const m = title.match(/Mood (\d+)%/);
  if (!e || !h || !s || !m) return null;
  const cr = title.match(/(\d+) cr/);
  return {
    energy: Number(e[1]),
    hunger: Number(h[1]),
    social: Number(s[1]),
    mood: Number(m[1]),
    ...(cr ? { budget: Number(cr[1]) } : {}),
  };
}

test("Amsterdam shows vitals-backed sentiment bubbles at a known tick, keeps labels clear, and toggles cleanly", {
  skip: !driver,
  timeout: 180_000,
}, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const project = amsterdamSociety();
  const namedIds = new Set(project.people.map((p) => p.id));
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 }, reducedMotion: "reduce", offline: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  const url = new URL("../../../../../dist/offline.html?page=canvas&project=" + project.id + "&quality=high#world", import.meta.url);
  await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });

  const pane = page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]');
  await pane.waitFor({ timeout: 60_000 });
  await page.locator('.live-dock[aria-busy="false"]').waitFor({ timeout: 60_000 });
  await painted(page);

  // Default ON in the unified Map layers picker, on one row beside Street plan inside the bottom-left map dock.
  const layersTrigger = page.getByRole("button", { name: "Map layers", exact: true });
  await layersTrigger.waitFor({ state: "visible" });
  const rowLayout = await page.evaluate(() => {
    const dock = document.querySelector<HTMLElement>(".map-dock")?.getBoundingClientRect();
    const controls = [...document.querySelectorAll<HTMLElement>(".map-dock .view-layers > button, .map-dock .view-layers > .map-layers-wrap > button")]
      .filter((el) => el.getClientRects().length > 0 && !el.hidden)
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { name: el.getAttribute("aria-label") ?? el.textContent ?? "", top: r.top, right: r.right, height: r.height };
      });
    return { dockRight: dock?.right ?? 0, controls };
  });
  assert.ok(rowLayout.controls.length >= 2, `expected Street plan + Map layers in VIEW row (got ${rowLayout.controls.length})`);
  const firstTop = rowLayout.controls[0]!.top;
  for (const btn of rowLayout.controls) {
    assert.ok(Math.abs(btn.top - firstTop) <= 2, `VIEW button "${btn.name}" must stay on one row without wrapping`);
    assert.ok(btn.right <= rowLayout.dockRight + 0.5, `VIEW button "${btn.name}" must fit inside .map-dock`);
  }
  await layersTrigger.click();
  const sentimentToggle = page.getByRole("button", { name: "Show agent sentiments", exact: true });
  await sentimentToggle.waitFor({ state: "visible" });
  assert.equal(await sentimentToggle.getAttribute("aria-pressed"), "true");
  assert.equal(await pane.getAttribute("data-show-sentiments"), "true");
  assert.equal(await pane.getAttribute("data-visible-sentiments"), "0");
  assert.equal(await page.locator(".city-sentiment-bubble:visible").count(), 0);
  await layersTrigger.click();

  // Jump to known morning rush time 08:25 (tick 2463 in Amsterdam).
  const pauseBtn = page.getByRole("button", { name: "Pause live simulation" });
  if (await pauseBtn.count()) await pauseBtn.click();
  await page.getByRole("button", { name: "Show session activity" }).click();
  await page.getByRole("button", { name: /^Jump to time/ }).click();
  await page.getByLabel("Target time").fill("08:25");
  await page.getByRole("button", { name: "Jump", exact: true }).click();
  await page.waitForFunction(() => {
    const dock = document.querySelector<HTMLElement>(".live-dock");
    const time = dock?.querySelector(".live-time")?.textContent ?? "";
    return dock?.getAttribute("aria-busy") === "false" && /08:2\d/.test(time);
  }, undefined, { timeout: 120_000 });

  // Focus Pieter de Vries (opens his floor with colleagues and resident labels) so we check both vitals match and label clearance.
  await page.getByRole("tab", { name: /People/ }).click();
  await page.getByRole("button", { name: "Inspect Pieter de Vries", exact: true }).click();
  await page.locator('.orbit-pane[data-following="pieter-de-vries"]').waitFor();
  await page.waitForFunction(() => !document.querySelector<HTMLElement>(".orbit-pane")?.dataset["cameraTransition"], undefined, { timeout: 15_000 });
  await painted(page);

  const visibleBubbles = page.locator(".city-sentiment-bubble:visible");
  const initialCount = await visibleBubbles.count();
  assert.ok(initialCount >= 1, `expected at least 1 visible sentiment bubble at street zoom (got ${initialCount})`);

  // Every visible bubble belongs to a named resident, uses the built-in vector glyph, and never covers the followed agent's label.
  const residentLabel = page.locator('.city-resident[data-orbit-id="pieter-de-vries"]:visible');
  const labelBox = await residentLabel.count() ? await residentLabel.boundingBox() : null;
  const bubbleInfo = await visibleBubbles.evaluateAll((els) =>
    els.map((el) => {
      const html = el as HTMLElement;
      const svg = html.querySelector("svg.city-sentiment-glyph");
      const r = html.getBoundingClientRect();
      return {
        agent: html.dataset["sentimentAgent"] ?? "",
        sentiment: html.dataset["sentiment"] ?? "",
        hasVectorGlyph: Boolean(svg && svg.getBoundingClientRect().width > 0),
        box: { x: r.x, y: r.y, width: r.width, height: r.height },
      };
    }),
  );

  for (const item of bubbleInfo) {
    assert.ok(namedIds.has(item.agent), `bubble agent "${item.agent}" must be a named society member, never a crowd member`);
    assert.ok(!item.agent.includes("."), `crowd id "${item.agent}" must never receive a sentiment bubble`);
    assert.equal(item.hasVectorGlyph, true, `bubble for ${item.agent} renders built-in SVG glyph`);
    if (labelBox) {
      assert.equal(overlaps(item.box, labelBox), false, `bubble for ${item.agent} must not cover followed agent label`);
    }
  }

  // Enable Vitals overlay via Map layers picker and verify each bubble matches the agent's live vitals and never covers their vitals badge.
  await layersTrigger.click();
  await page.getByRole("button", { name: "Show agent vitals", exact: true }).click();
  await painted(page);

  const vitalsEntries = await page.locator(".city-vital-badge:visible").evaluateAll((els) =>
    els.map((el) => {
      const html = el as HTMLElement;
      const r = html.getBoundingClientRect();
      return {
        agent: html.dataset["vitalAgent"] ?? "",
        title: html.title,
        box: { x: r.x, y: r.y, width: r.width, height: r.height },
      };
    }),
  );
  const vitalsByAgent = new Map(vitalsEntries.map((v) => [v.agent, v]));

  const bubblesWithVitals = await visibleBubbles.evaluateAll((els) =>
    els.map((el) => {
      const html = el as HTMLElement;
      const r = html.getBoundingClientRect();
      return {
        agent: html.dataset["sentimentAgent"] ?? "",
        sentiment: html.dataset["sentiment"] ?? "",
        box: { x: r.x, y: r.y, width: r.width, height: r.height },
      };
    }),
  );

  let matchedCount = 0;
  for (const b of bubblesWithVitals) {
    const v = vitalsByAgent.get(b.agent);
    if (!v) continue;
    const parsed = parseVitalsTitle(v.title);
    assert.ok(parsed, `could not parse vitals title "${v.title}"`);
    const nearby = Math.max(0, vitalsEntries.length - 1);
    // Badge titles round each vital to the nearest integer (e.g. 81.7 -> 82%), so check the [-0.5, +0.5] band.
    const band = [
      evaluateSentiment(parsed, { nearbyCount: nearby }),
      evaluateSentiment({ ...parsed, energy: parsed.energy - 0.5, mood: parsed.mood - 0.5, social: parsed.social - 0.5, hunger: parsed.hunger + 0.5 }, { nearbyCount: nearby }),
      evaluateSentiment({ ...parsed, energy: parsed.energy + 0.5, mood: parsed.mood + 0.5, social: parsed.social + 0.5, hunger: parsed.hunger - 0.5 }, { nearbyCount: nearby }),
    ].filter((entry): entry is NonNullable<typeof entry> => entry !== null);
    assert.ok(band.length > 0, `expected vitals for ${b.agent} (${v.title}) to map to a sentiment`);
    assert.ok(
      band.some((entry) => entry.sentiment === b.sentiment),
      `bubble sentiment "${b.sentiment}" for ${b.agent} should match vitals (${v.title}); band produced ${[...new Set(band.map((e) => e.sentiment))].join(", ")}`,
    );
    assert.equal(overlaps(b.box, v.box), false, `bubble for ${b.agent} must not overlap their vitals badge`);
    matchedCount++;
  }
  assert.ok(matchedCount >= 1, "verified at least one visible bubble against its rendered live vitals");

  // Toggling Sentiment off hides all bubbles immediately; toggling back on restores them.
  await sentimentToggle.click();
  await painted(page);
  assert.equal(await sentimentToggle.getAttribute("aria-pressed"), "false");
  assert.equal(await pane.getAttribute("data-show-sentiments"), "false");
  assert.equal(await pane.getAttribute("data-visible-sentiments"), "0");
  assert.equal(await visibleBubbles.count(), 0);

  await sentimentToggle.click();
  await painted(page);
  assert.equal(await sentimentToggle.getAttribute("aria-pressed"), "true");
  assert.equal(await pane.getAttribute("data-show-sentiments"), "true");
  assert.ok((await visibleBubbles.count()) >= 1, "toggling Sentiment back on restores visible bubbles");
  await layersTrigger.click();

  // Stopping follow closes the interior while keeping the agent selected: indoor bubbles must NOT float over closed roofs.
  await pane.getByRole("button", { name: "Stop following Pieter de Vries", exact: true }).click();
  await page.locator('.orbit-pane[data-cutaway=""][data-cut-depth="0"]').waitFor();
  await painted(page);
  assert.equal(
    await page.locator('.city-sentiment-bubble[data-sentiment-agent="pieter-de-vries"]:visible').count(),
    0,
    "indoor agent bubble hides once the building interior closes",
  );

  assert.deepEqual(errors, []);
});
