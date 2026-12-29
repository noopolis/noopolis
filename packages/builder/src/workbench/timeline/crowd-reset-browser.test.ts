import assert from "node:assert/strict";
import { test } from "vitest";
import { emptyWorkspace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { driver, launchChrome } from "../../../scripts/chrome-driver.ts";
import { serveDist } from "../../../scripts/static-site-driver.ts";
import { openWithWorkspace } from "../../../scripts/workspace-driver.ts";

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
