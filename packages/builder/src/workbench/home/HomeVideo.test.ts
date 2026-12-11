import { test } from "vitest";
import assert from "node:assert/strict";
import { stat } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HomeVideo } from "./HomeVideo.tsx";

const restoreLocation = (original: PropertyDescriptor | undefined): void => {
  if (original) Object.defineProperty(globalThis, "location", original);
  else Reflect.deleteProperty(globalThis, "location");
};

test("the home backdrop paints its poster first and leaves the loop for after the page has loaded", (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("http://localhost/studio/") });
  t.onTestFinished(() => restoreLocation(original));
  const html = renderToStaticMarkup(createElement(HomeVideo));
  assert.match(html, /^<div class="home-video" aria-hidden="true"><video [^>]*poster="http:\/\/localhost\/studio\/home\/scenes-loop\.avif"/);
  assert.match(html, /\bmuted=""/);
  assert.match(html, /\bloop=""/);
  assert.match(html, /\bplaysinline=""/i);
  assert.match(html, /preload="none"/);
  assert.doesNotMatch(html, /\bsrc=/);
});

test("the home loop and its poster stay small enough to ship with the site", async () => {
  const size = async (file: string): Promise<number> => (await stat(new URL("../../../public/home/" + file, import.meta.url))).size;
  assert.ok(await size("scenes-loop.mp4") < 3_000_000);
  assert.ok(await size("scenes-loop.avif") < 200_000);
});
