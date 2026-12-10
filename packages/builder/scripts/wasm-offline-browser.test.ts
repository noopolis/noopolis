import { test } from "vitest";
import { emptyWorkspace } from "@noopolis/model";
import { amsterdamSociety } from "../src/simulation/cities/index.ts";
import { driver, launchChrome } from "./chrome-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";

for (const core of ["wasm", "js"]) {
  test(`offline world opens and restarts with ${core}`, { skip: !driver, timeout: 90_000 }, async (t) => {
    const browser = await launchChrome();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ offline: true });
    await page.addInitScript((blockWasm) => {
      const create = URL.createObjectURL.bind(URL);
      const revoke = URL.revokeObjectURL.bind(URL);
      const blobs = new Map<string, Blob>();
      if (blockWasm) {
        URL.createObjectURL = (source) => {
          const url = create(source);
          if (source instanceof Blob) blobs.set(url, source);
          return url;
        };
        URL.revokeObjectURL = (url) => {
          blobs.delete(url);
          revoke(url);
        };
      }
      window.Worker = class extends Worker {
        constructor(url: string | URL, options?: WorkerOptions) {
          const isWorld = options?.name === "Noopolis world";
          let blockedUrl: string | undefined;
          if (isWorld && blockWasm) {
            const source = blobs.get(String(url));
            if (!source) throw Error("The offline world worker did not load from a blob.");
            blockedUrl = create(new Blob([
              'Object.defineProperty(self, "WebAssembly", { value: undefined });\n',
              source,
            ], { type: "text/javascript" }));
          }
          super(blockedUrl ?? url, options);
          if (blockedUrl) revoke(blockedUrl);
          if (!isWorld) return;
          let opens = 0;
          this.addEventListener("message", ({ data }: MessageEvent<{
            type: string;
            frame: { tick: number };
            wasmCoreActive: boolean;
          }>) => {
            if (data.type !== "frame" || data.frame.tick !== 0 || typeof data.wasmCoreActive !== "boolean") return;
            opens++;
            document.documentElement.dataset.clearanceCore = data.wasmCoreActive ? "wasm" : "js";
            document.documentElement.dataset.clearanceOpens = String(opens);
          });
        }
      };
    }, core === "js");
    const project = amsterdamSociety();
    const url = new URL(`../dist/offline.html?page=canvas&project=${project.id}&quality=low#world`, import.meta.url);
    await openWithWorkspace(page, url.href, { ...emptyWorkspace(), active: project.id, societies: [project] });
    const opened = (count: number) => page.locator(`html[data-clearance-core="${core}"][data-clearance-opens="${count}"]`);
    await opened(1).waitFor({ timeout: 60_000 });
    await page.locator(".live-dock[aria-busy=false]").waitFor();
    await page.getByRole("button", { name: "Show session activity" }).click();
    await page.getByRole("button", { name: "Reset session" }).click();
    await page.locator("#dialog").getByRole("button", { name: "Reset session" }).click();
    await opened(2).waitFor();
    await page.locator('.orbit-pane[data-live-tick]').waitFor();
  });
}
