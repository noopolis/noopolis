import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test, vi } from "vitest";
import type { Browser } from "playwright-core";
import { driver, gpuGl, launchChrome, playwrightDisabledFeatures } from "./chrome-driver.ts";

const switches = async (browser: Browser): Promise<string[]> => {
  const page = await browser.newPage();
  await page.goto("chrome://version");
  const line = (await page.locator("#command_line").textContent()) ?? "";
  return line.split(" ").filter(arg => arg.startsWith("--disable-features="));
};

test("the driver keeps Playwright's disabled features in the one --disable-features switch Chrome reads",
  { skip: !driver, timeout: 30000 }, async t => {
    const { chromium } = (await import(driver ?? "playwright-core")) as typeof import("playwright-core");
    const plain = await chromium.launch({ channel: "chrome", headless: true });
    t.onTestFinished(() => plain.close());
    assert.deepEqual(await switches(plain), ["--disable-features=" + playwrightDisabledFeatures.join(",")],
      "Playwright changed its disabled features; copy its list into chrome-driver.ts");
    const ours = await launchChrome();
    t.onTestFinished(() => ours.close());
    const [only, ...rest] = await switches(ours);
    assert.deepEqual(rest, []);
    const features = only?.split("=")[1]?.split(",") ?? [];
    for (const feature of playwrightDisabledFeatures) assert.ok(features.includes(feature), feature);
    assert.equal(features.includes("MacAppCodeSignClone"), process.platform === "darwin");
  });

test("every reload of a file:// page starts with the localStorage the previous document wrote",
  { skip: !driver, timeout: 30000 }, async t => {
    const dir = await mkdtemp(path.join(tmpdir(), "noopolis-storage-"));
    t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
    const file = path.join(dir, "page.html");
    await writeFile(file, "<!doctype html><script>window.started = localStorage.getItem('saved');</script>");
    const browser = await launchChrome();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage();
    await page.goto(pathToFileURL(file).href);
    const seen: (string | null)[] = [];
    for (let i = 0; i < 10; i++) {
      await page.evaluate((n) => localStorage.setItem("saved", String(n)), i);
      await page.reload();
      seen.push(await page.evaluate(() => (window as Window & { started?: string | null }).started ?? null));
    }
    assert.deepEqual(seen, Array.from({ length: 10 }, (_, i) => String(i)));
  });

test("a page opens in the look NOOPOLIS_LOOK names until it chooses one itself",
  { skip: !driver, timeout: 30000 }, async t => {
    const dir = await mkdtemp(path.join(tmpdir(), "noopolis-look-"));
    t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
    const file = path.join(dir, "page.html");
    await writeFile(file, "<!doctype html><script>window.started = localStorage.getItem('noopolis.look');</script>");
    vi.stubEnv("NOOPOLIS_LOOK", "current");
    vi.resetModules();
    t.onTestFinished(() => { vi.unstubAllEnvs(); vi.resetModules(); });
    const browser = await (await import("./chrome-driver.ts")).launchChrome();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage(), started = () => page.evaluate(() => (window as Window & { started?: string | null }).started);
    await page.goto(pathToFileURL(file).href);
    assert.equal(await started(), "current");
    await page.evaluate(() => localStorage.setItem("noopolis.look", "detailed"));
    await page.reload();
    assert.equal(await started(), "detailed");
  });

// A lost context reads back zeros, which a picture test takes for an empty scene. On the CI runner, Vulkan switches
// that also moved Chrome's compositor to Vulkan lost the context of every canvas on a page, and the clouds read as a
// clear sky. A canvas outside the page kept its context, so this one is on the page and shown for a few frames.
test("a canvas on the page keeps its WebGL context and reads back what it drew, on the GPU when NOOPOLIS_GPU asks",
  { skip: !driver, timeout: 30000 }, async t => {
    const browser = await launchChrome();
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage();
    await page.setContent("<!doctype html><canvas width=8 height=8></canvas>");
    const drawn = await page.evaluate(async () => {
      const gl = document.querySelector("canvas")?.getContext("webgl2", { preserveDrawingBuffer: true });
      if (!gl) return null;
      gl.clearColor(1, 0, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      const pixel = new Uint8Array(4);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "");
      return { lost: gl.isContextLost(), pixel: [...pixel], renderer };
    });
    assert.ok(drawn, "no WebGL2 context");
    // The CI log names the card every browser test drew on.
    console.info("WebGL renderer: " + drawn.renderer);
    assert.equal(drawn.lost, false, "context lost on " + drawn.renderer);
    assert.deepEqual(drawn.pixel, [255, 0, 255, 255]);
    if (gpuGl) assert.doesNotMatch(drawn.renderer, /SwiftShader|llvmpipe/i, "NOOPOLIS_GPU drew in software");
  });
