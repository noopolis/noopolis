import test from "node:test";
import assert from "node:assert/strict";
import { workspace } from "./views.js";
import { buildScene } from "./layout.js";
import { bulletinDesign } from "./bulletin-example.js";

test("the welcome route renders the live canvas and both project starts in one workspace", (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", { configurable: true, value: new URL("http://localhost/studio/") });
  t.after(() => (original ? Object.defineProperty(globalThis, "location", original) : delete globalThis.location));
  const s = bulletinDesign();
  const data = { societies: [s], favourites: [], preview: true };
  const ui = {
    page: "home",
    view: "map",
    focus: s.id,
    selected: "kit",
    zoom: 1,
    start: "welcome",
    starterType: "society",
  };
  const scene = buildScene(s);
  const render = () => workspace(data, s, ui, scene);
  const html = render();
  assert.match(html, /class="viewport /);
  assert.match(html, /data-frame="local-newsroom"/);
  assert.match(html, /data-node="kit"/);
  assert.match(html, /data-action="starter" data-id="blank"/);
  assert.match(html, /data-action="starter" data-id="presets"/);
  assert.doesNotMatch(html, /class="starter-option recent-project"/);
  data.preview = false;
  assert.match(render(), /class="starter-option recent-project"/);
  ui.start = "presets";
  assert.match(render(), /data-action="start-template" data-id="society-evening-edition"/);
  ui.start = "blank";
  assert.match(render(), /id="blank-project"/);
});
