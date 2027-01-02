import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { PNG } from "pngjs";

export async function watchCityReveal(page: Page): Promise<void> {
  await page.evaluate(() => {
    const observer = new MutationObserver((changes) => {
      const picture = changes.map(({ target }) => target)
        .find((target): target is Element => target instanceof Element && target.matches(".opening-world-cover[data-world-ready]"));
      if (!picture) return;
      const pane = document.querySelector<HTMLElement>("#app .orbit-pane");
      document.documentElement.dataset["tilesAtReveal"] = pane?.dataset["mapTilesPending"] ?? "unknown";
      for (const layer of [pane?.querySelector("#orbit"), picture]) {
        const fade = layer?.getAnimations().find((animation) =>
          animation instanceof CSSTransition && animation.transitionProperty === "opacity");
        if (!fade || !layer) continue;
        fade.pause();
        fade.currentTime = 0;
        layer.setAttribute("data-probe-fade", "");
        break;
      }
      observer.disconnect();
    });
    observer.observe(document, { subtree: true, attributes: true, attributeFilter: ["data-world-ready"] });
  });
}

export async function assertCityFadeBrightness(page: Page): Promise<void> {
  const pane = page.locator("#app .orbit-pane"), bounds = await pane.boundingBox();
  assert.ok(bounds);
  const clip = { x: bounds.x, y: bounds.y + 48, width: bounds.width, height: Math.floor(bounds.height * .55) };
  const layer = pane.locator("[data-probe-fade]");
  await layer.waitFor({ timeout: 60_000 });
  async function brightness(): Promise<number> {
    const { data } = PNG.sync.read(await page.screenshot({ clip, scale: "css", animations: "allow" }));
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      sum += .2126 * data[i]! + .7152 * data[i + 1]! + .0722 * data[i + 2]!;
    }
    return sum / (data.length / 4);
  }
  const samples = [];
  for (const fraction of [0, .25, .5, .75]) {
    await layer.evaluate((element, value) => {
      const fade = element.getAnimations().find((animation) =>
        animation instanceof CSSTransition && animation.transitionProperty === "opacity");
      if (!fade?.effect) throw Error("City reveal transition was lost.");
      fade.currentTime = Number(fade.effect.getTiming().duration) * value;
      return new Promise<void>((ready) => requestAnimationFrame(() => requestAnimationFrame(() => ready())));
    }, fraction);
    samples.push(await brightness());
  }
  await layer.evaluate((element) => { for (const animation of element.getAnimations()) animation.finish(); });
  await pane.locator(".opening-world-cover").waitFor({ state: "detached" });
  samples.push(await brightness());
  const floor = Math.min(samples[0]!, samples[4]!);
  assert.ok(samples.slice(1, 4).every((value) => value >= floor),
    "City reveal brightness at 0%, 25%, 50%, 75% and 100%: " + samples.map((value) => value.toFixed(2)).join(", "));
}
