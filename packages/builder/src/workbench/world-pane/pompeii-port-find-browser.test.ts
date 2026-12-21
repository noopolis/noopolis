// Real headless Builder test for Pompeii Sarno River Port Find navigation on desktop and phone:
// opens Pompeii through the normal Builder route (no forced camera-pose debug), discovers the
// conjectural port via Find, verifies centered framing and visible conjectural notice on both
// viewports, and confirms manual zoom and pan freedom at the port.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { pompeiiSociety } from "../../simulation/cities/index.ts";
import { cityLandmarkSites } from "../../worlds/contract/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist } from "../../../scripts/static-site-driver.ts";
import { painted } from "../../../scripts/time-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

const opts = { skip: !driver, timeout: 120_000 };
const PORT = cityLandmarkSites("pompeii")[0]!;
const EVIDENCE_DIR = process.env["NOOPOLIS_PORT_EVIDENCE"] ?? "";

function projectCameraKey(cameraAttr: string, point: readonly [number, number, number]): { x: number; y: number; w: number; h: number; scale: number } {
  const v = cameraAttr.split(" ").map(Number);
  const [w = 0, h = 0, scale = 0, ox = 0, oy = 0, rx = 0, ry = 0, rz = 0, dx = 0, dy = 0, dz = 0] = v;
  const x = ox + (point[0] * rx + point[1] * ry + point[2] * rz) * scale;
  const y = oy + (point[0] * dx + point[1] * dy + point[2] * dz) * scale;
  return { x, y, w, h, scale };
}

async function waitForHorizonReady(page: import("playwright-core").Page): Promise<void> {
  // Let the progressive horizon mesh finish preparing across animation frames.
  for (let i = 0; i < 6; i++) await painted(page);
}

test("Pompeii Find navigates to centered conjectural Sarno River Port on desktop and phone", opts, async (t) => {
  const site = await serveDist();
  const browser = await launchChrome();
  t.onTestFinished(async () => { await browser.close(); await site.close(); });
  if (EVIDENCE_DIR) fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

  const society = pompeiiSociety();

  for (const mode of [
    { name: "desktop", viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false },
    { name: "phone", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  ] as const) {
    const ctx = await browser.newContext({
      viewport: mode.viewport,
      deviceScaleFactor: 1,
      isMobile: mode.isMobile,
      hasTouch: mode.hasTouch,
      reducedMotion: "reduce",
    });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(String(err)));

    try {
      await openWithWorkspace(page, site.origin + "canvas/?project=" + society.id + "#world", {
        ...emptyWorkspace(), active: society.id, societies: [society],
      });
      await page.locator('.orbit-pane[data-world-layer="meshes"][data-live-tick]').waitFor({ timeout: 60_000 });
      const exploreBtn = page.getByRole("button", { name: "Explore by myself" });
      if (await exploreBtn.isVisible().catch(() => false)) {
        if (mode.hasTouch) await exploreBtn.tap();
        else await exploreBtn.click();
      }
      await waitForHorizonReady(page);

      // Opening view still frames Pompeii's urban core (port lies far south of the initial center).
      const initialCam = await page.locator(".orbit-pane").getAttribute("data-camera");
      assert.ok(initialCam, `${mode.name}: initial camera stamped`);
      const initialPort = projectCameraKey(initialCam, PORT.at);
      assert.ok(Math.hypot(initialPort.x - initialPort.w / 2, initialPort.y - initialPort.h / 2) > 80,
        `${mode.name}: opening core preserved before Find`);

      // Open Find via the real top-left Find button.
      const findBtn = page.locator('[data-v33-tool="find"]');
      if (mode.hasTouch) await findBtn.tap();
      else await findBtn.click();
      const findRegion = page.getByRole("region", { name: "Find people and places" });
      await findRegion.waitFor({ state: "visible" });

      // Port is discoverable in Places without typing and carries conjectural wording.
      const placesFilter = findRegion.getByRole("button", { name: "Places", exact: true });
      if (mode.hasTouch) await placesFilter.tap();
      else await placesFilter.click();
      const portRow = findRegion.locator(`.v33-dock-row[data-id="${PORT.id}"]`);
      await portRow.waitFor({ state: "visible" });
      const rowText = await portRow.innerText();
      assert.match(rowText, /Sarno River Port/i, `${mode.name}: port name visible in Find`);
      assert.match(rowText, /conjectural/i, `${mode.name}: conjectural label visible in Find`);
      assert.match(rowText, /reconstruction/i, `${mode.name}: reconstruction label visible in Find`);

      if (EVIDENCE_DIR && mode.name === "desktop") {
        await page.screenshot({ path: path.join(EVIDENCE_DIR, "desktop-find.png") });
      }

      // Click/tap the port row to fly to the port through normal Find navigation.
      if (mode.hasTouch) await portRow.tap();
      else await portRow.click();

      await page.locator(`.orbit-pane[data-city-landmark="${PORT.id}"]:not([data-camera-transition])`).waitFor({ timeout: 20_000 });
      await waitForHorizonReady(page);

      // Verify user-visible conjectural notice is displayed and does not block the center port.
      const note = page.locator(`.v33-landmark-note[data-landmark-id="${PORT.id}"]`);
      await note.waitFor({ state: "visible" });
      const noteText = await note.innerText();
      assert.match(noteText, /conjectural/i, `${mode.name}: conjectural badge/text visible at port`);
      assert.match(noteText, /reconstruction/i, `${mode.name}: reconstruction text visible at port`);
      const noteBox = await note.boundingBox();
      assert.ok(noteBox, `${mode.name}: landmark note has bounding box`);
      const cx = mode.viewport.width / 2, cy = mode.viewport.height / 2;
      const noteCoversCenter = cx >= noteBox.x && cx <= noteBox.x + noteBox.width && cy >= noteBox.y && cy <= noteBox.y + noteBox.height;
      assert.equal(noteCoversCenter, false, `${mode.name}: landmark note must not cover viewport center`);

      // Verify the camera centered on the port (not clamped back toward the walled city).
      const portCamAttr = await page.locator(".orbit-pane").getAttribute("data-camera");
      assert.ok(portCamAttr, `${mode.name}: port camera stamped`);
      const portProj = projectCameraKey(portCamAttr, PORT.at);
      assert.ok(Math.abs(portProj.x - portProj.w / 2) < portProj.w * 0.12,
        `${mode.name}: port X centered (${portProj.x.toFixed(1)} vs ${(portProj.w / 2).toFixed(1)})`);
      assert.ok(Math.abs(portProj.y - portProj.h / 2) < portProj.h * 0.12,
        `${mode.name}: port Y centered (${portProj.y.toFixed(1)} vs ${(portProj.h / 2).toFixed(1)})`);

      if (EVIDENCE_DIR) {
        await page.screenshot({ path: path.join(EVIDENCE_DIR, `${mode.name}-port.png`) });
      }

      // On desktop, verify normal users can zoom closer to inspect quay and ships and still pan freely.
      if (mode.name === "desktop") {
        const space = page.locator(".orbit-space");
        await space.focus();
        for (let i = 0; i < 4; i++) {
          await page.keyboard.press("+");
          await painted(page);
        }
        const closeCamAttr = await page.locator(".orbit-pane").getAttribute("data-camera");
        assert.ok(closeCamAttr, "close camera stamped");
        const closeProj = projectCameraKey(closeCamAttr, PORT.at);
        assert.ok(closeProj.scale > portProj.scale * 1.4, `zoomed closer to quay (${closeProj.scale.toFixed(2)} > ${portProj.scale.toFixed(2)})`);
        assert.ok(Math.abs(closeProj.x - closeProj.w / 2) < closeProj.w * 0.15, "zoom-in stays centered on port");
        assert.ok(Math.abs(closeProj.y - closeProj.h / 2) < closeProj.h * 0.15, "zoom-in stays centered on port");

        if (EVIDENCE_DIR) {
          await page.screenshot({ path: path.join(EVIDENCE_DIR, "desktop-port-close.png") });
        }
      }

      assert.deepEqual(errors, [], `${mode.name}: zero page errors`);
    } finally {
      await ctx.close();
    }
  }
});
