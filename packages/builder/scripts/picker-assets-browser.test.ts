import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { emptyWorkspace } from "@noopolis/model";
import { test } from "vitest";
import { buildNewSimItems, publishedPickerLaunch } from "../src/workbench/home/index.ts";
import type { PickerCard } from "../src/app/index.ts";
import { distFile } from "./dist-driver.ts";

test.skipIf(!process.env.NOOPOLIS_PLAYWRIGHT)("the built picker matches the shipped project data and stays within its budgets", async (t) => {
  const html = await readFile(distFile("index.html"), "utf8");
  assert.doesNotMatch(html, /<template id="opening-editor-template"/);
  const frame = /<meta name="noopolis-picker-frame" content="\.\/([^"]+)">/.exec(html)?.[1];
  assert.ok(frame);
  assert.match(await readFile(distFile(frame), "utf8"), /class="map-stage"/);
  const source = /<script type="application\/json" id="picker-card-data">([^<]+)<\/script>/.exec(html)?.[1];
  assert.ok(source);
  const cards: PickerCard[] = JSON.parse(source);
  const prior = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("https://picker.example/") });
  t.onTestFinished(() => {
    if (prior) Object.defineProperty(globalThis, "location", prior);
    else Reflect.deleteProperty(globalThis, "location");
  });
  const live = buildNewSimItems({ ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] });
  assert.deepEqual(cards.map(({ choiceId, name, section, description, countLabel }) =>
    ({ choiceId, name, section, description, countLabel })), live.map(({ choiceId, name, section, description, countLabel }) =>
    ({ choiceId, name, section, description, countLabel })));

  assert.deepEqual(cards.map(({ launch }) => launch), live.map(publishedPickerLaunch));

  const files = [...new Set(html.match(/assets\/picker-(boot|critical)-[a-f0-9]+\.(?:css|js)/g))];
  assert.equal(files.length, 2);
  const [script, style] = await Promise.all(["boot", "critical"].map(async (stem) => {
    const file = files.find((item) => item.includes(stem));
    assert.ok(file);
    return gzipSync(await readFile(distFile(file))).byteLength;
  }));
  assert.ok(script !== undefined && script + gzipSync(html).byteLength <= 64 * 1024, `picker script and HTML: ${script} + ${gzipSync(html).byteLength}`);
  assert.ok(style !== undefined && style <= 60 * 1024, `picker CSS: ${style}`);
});
