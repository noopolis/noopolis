import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

test("a jump after Reset while the crowd loads lands at 10:00 the next day", { skip: !driver, timeout: 180_000 }, async () => {
  const project = validateSociety(registryDocument("society/amsterdam-ndsm"));
  project.liveSession = { ...project.liveSession, startMinute: 630 };
  const browser = await launchChrome(), site = await serveDist();
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    // Keep the first session on screen through both clicks, even on a fast machine.
    await page.addInitScript(() => {
      const Native = window.Worker;
      window.Worker = class extends Native {
        override set onmessage(handler: Worker["onmessage"]) {
          super.onmessage = handler && ((event: MessageEvent) => {
            if (event.data.type === "compiled" && !event.data.prepared.crowdLater) {
              document.documentElement.dataset["crowdReady"] = "true";
              window.addEventListener("release-crowd", () => handler.call(this, event), { once: true });
            } else handler.call(this, event);
          });
        }
        override get onmessage(): Worker["onmessage"] { return super.onmessage; }
      };
    });
    await openWithWorkspace(page, site.origin + "canvas/?project=" + project.id + "#world", { ...emptyWorkspace(), active: project.id, societies: [project] });
    await page.locator("html[data-crowd-ready] .orbit-pane[data-live-tick]").waitFor({ timeout: 90_000 });
    const dock = page.locator(".live-dock");
    assert.match(await dock.locator(".live-time").innerText(), /10:30/);
    await page.getByRole("button", { name: "Show session activity" }).click();
    await page.getByRole("button", { name: "Reset session", exact: true }).click();
    await page.getByRole("dialog", { name: "Reset session?" }).getByRole("button", { name: "Reset session" }).click();
    await page.locator(".activity-time-chip").click();
    await page.getByRole("button", { name: "Jump to 10:00" }).first().click();
    await page.evaluate(() => window.dispatchEvent(new Event("release-crowd")));
    await page.locator('.orbit-pane[data-crowd-total="1100"]').waitFor({ timeout: 90_000 });
    await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached", timeout: 90_000 });
    assert.match(await dock.locator(".live-time").innerText(), /10:00/);
  } finally { await browser.close(); await site.close(); }
});

test("reset while paused has the whole crowd at tick zero, also on reload", { skip: !driver, timeout: 120_000 }, async () => {
  const project = validateSociety(registryDocument("society/amsterdam-ndsm"));
  project.liveSession = { ...project.liveSession, speed: 60 };
  const browser = await launchChrome(), site = await serveDist();
  try {
    const page = await browser.newPage();
    // Let the first minute play before the compiler asks for the clock, even on a fast machine.
    const gate = await page.addInitScript(() => {
      const Native = window.Worker;
      window.Worker = class extends Native {
        override postMessage(message: unknown, transfer: Transferable[] | StructuredSerializeOptions = []): void {
          if ((message as { type?: string })?.type === "restart") document.documentElement.dataset["restarted"] = "true";
          if (Array.isArray(transfer)) super.postMessage(message, transfer);
          else super.postMessage(message, transfer);
        }
        override set onmessage(handler: Worker["onmessage"]) {
          super.onmessage = handler && ((event: MessageEvent) => {
            const { type, prepared } = event.data;
            if (type === "compiled" && prepared.input?.settings.crowdFrom)
              document.documentElement.dataset["crowdFrom"] = String(prepared.input.settings.crowdFrom);
            const deliver = (): void => {
              if (type === "clock" && !(Number(document.querySelector(".orbit-pane")?.getAttribute("data-live-tick")) >= 14))
                requestAnimationFrame(deliver);
              else handler.call(this, event);
            };
            deliver();
          });
        }
        override get onmessage(): Worker["onmessage"] { return super.onmessage; }
      };
    });
    await openWithWorkspace(page, site.origin + "canvas/?project=" + project.id + "#world", { ...emptyWorkspace(), active: project.id, societies: [project] });
    const pane = page.locator(".orbit-pane[data-live-tick]");
    const settled = async (): Promise<void> => {
      await page.locator('.live-dock[aria-busy="false"]').waitFor({ state: "attached" });
      await pane.waitFor();
    };
    await page.locator("html[data-crowd-from]").waitFor({ state: "attached" });
    await settled();
    await page.getByRole("button", { name: "Pause live simulation" }).click();
    await settled();
    const total = await pane.getAttribute("data-crowd-total");
    assert.equal(total, "1100");
    await page.getByRole("button", { name: "Show session activity" }).click();
    await page.getByRole("button", { name: "Reset session", exact: true }).click();
    await page.getByRole("dialog", { name: "Reset session?" }).getByRole("button", { name: "Reset session" }).click();
    await page.locator('.orbit-pane[data-live-tick="0"]').waitFor();
    await settled();
    assert.equal(await pane.getAttribute("data-crowd-total"), total);
    assert.equal(await page.locator("html").getAttribute("data-restarted"), "true", "restart the day already in the worker");
    await gate.dispose();
    await page.reload();
    await settled();
    assert.equal(await pane.getAttribute("data-live-tick"), "0");
    assert.equal(await pane.getAttribute("data-crowd-total"), total);
  } finally { await browser.close(); await site.close(); }
});
