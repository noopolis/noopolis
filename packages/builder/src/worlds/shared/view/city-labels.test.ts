// City labels avoid overlaps, avoid reserved HUD obstacles, cap density on compact views, and reveal omitted places via
// selection (Find) and zoom.
import assert from "node:assert/strict";
import { afterEach, test } from "vitest";
import type { Society } from "@noopolis/model";
import type { SceneCamera } from "../layout/index.ts";
import { cityLabels, type CityLabelUi, type LabelCity, type LabelPlace } from "./city-labels.ts";
import type { Occupied } from "./scene-labels.ts";

class StubEl {
  tagName: string;
  className = "";
  hidden = false;
  title = "";
  textContent = "";
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  children: StubEl[] = [];
  private attrs = new Map<string, string>();
  private classes = new Set<string>();
  offsetWidth = 140;
  offsetHeight = 32;
  classList = {
    add: (...names: string[]) => { for (const n of names) this.classes.add(n); },
    toggle: (name: string, force?: boolean) => {
      const on = force ?? !this.classes.has(name);
      if (on) this.classes.add(name); else this.classes.delete(name);
      return on;
    },
    contains: (name: string) => this.classes.has(name),
  };
  constructor(tag: string) { this.tagName = tag.toUpperCase(); }
  setAttribute(k: string, v: string): void { this.attrs.set(k, v); }
  getAttribute(k: string): string | null { return this.attrs.get(k) ?? null; }
  append(...nodes: (StubEl | string)[]): void {
    for (const n of nodes) {
      if (typeof n === "string") this.textContent += n;
      else { this.children.push(n); this.textContent += n.textContent; }
    }
  }
  replaceChildren(...nodes: StubEl[]): void {
    this.children = [...nodes];
    this.textContent = nodes.map((n) => n.textContent).join("");
  }
  querySelectorAll(): StubEl[] { return []; }
  closest(): StubEl | null { return null; }
  parentElement: StubEl | null = null;
  isConnected = true;
}

const origDoc = globalThis.document;
afterEach(() => {
  if (origDoc) globalThis.document = origDoc;
  else delete (globalThis as { document?: Document }).document;
});

function installStubDoc(): StubEl {
  const layer = new StubEl("div");
  globalThis.document = {
    createElement: (tag: string) => new StubEl(tag),
    createElementNS: (_ns: string, tag: string) => new StubEl(tag),
    fonts: { status: "loaded" },
  } as unknown as Document;
  return layer;
}

function makeCamera(w: number, h: number, scale: number): SceneCamera {
  return {
    w, h, scale, fit: scale, ox: w / 2, oy: h / 2, center: [0, 0, 0],
    right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0],
    project: ([x = 0, , z = 0]) => ({ x: w / 2 + x * scale, y: h / 2 + z * scale, depth: 0 }),
  };
}

function parseBox(el: StubEl): Occupied {
  const m = /translate\((-?\d+)px,(-?\d+)px\)/.exec(el.style["transform"] ?? "");
  return { x: Number(m?.[1] ?? 0), y: Number(m?.[2] ?? 0), w: el.offsetWidth, h: el.offsetHeight };
}

function overlaps(a: Occupied, b: Occupied): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function crowdedCity(): { society: Society; city: LabelCity; places: LabelPlace[] } {
  const society = {
    id: "test-city",
    name: "Test City",
    teams: [{ id: "d1", name: "District 1" }, { id: "d2", name: "District 2" }],
    people: [],
  } as unknown as Society;
  const places: LabelPlace[] = Array.from({ length: 16 }, (_, i) => ({
    id: `landmark-${i}`,
    name: `Temple ${i}`,
    kind: "office",
    anchor: [(i % 4) * 14 - 21, 0, Math.floor(i / 4) * 10 - 15],
    unlettered: true,
  }));
  const city: LabelCity = {
    places: new Map(places.map((p) => [p.id, p])),
    districts: new Map([
      ["d1", { id: "d1", name: "District 1", bounds: [-50, 0, -50, 50] }],
      ["d2", { id: "d2", name: "District 2", bounds: [0, 50, -50, 50] }],
    ]),
  };
  return { society, city, places };
}

test("crowded unlettered landmarks never overlap each other or reserved HUD rects", () => {
  const layer = installStubDoc();
  const { society, city, places } = crowdedCity();
  const ui: CityLabelUi = { zoom: 1, selected: null };
  const position = cityLabels(layer as unknown as HTMLElement, society, ui, city, true, places);
  const hud: Occupied[] = [{ x: 8, y: 0, w: 374, h: 320 }];
  position(makeCamera(390, 740, 2.2), 390, 740, null, null, hud);
  const visible = layer.children.filter((el) => el.dataset["placeKind"] === "office" && !el.hidden);
  assert.ok(visible.length <= 3, `phone overview should cap floating place cards, got ${visible.length}`);
  const boxes = visible.map(parseBox);
  for (let i = 0; i < boxes.length; i++) {
    assert.equal(overlaps(boxes[i]!, hud[0]!), false, "visible label must not overlap HUD panel");
    for (let j = i + 1; j < boxes.length; j++) {
      assert.equal(overlaps(boxes[i]!, boxes[j]!), false, "visible labels must not overlap each other");
    }
  }
});

test("selected place via Find always renders and zooming in reveals omitted places", () => {
  const layer = installStubDoc();
  const { society, city, places } = crowdedCity();
  const ui: CityLabelUi = { zoom: 1, selected: "landmark-15" };
  const position = cityLabels(layer as unknown as HTMLElement, society, ui, city, true, places);
  position(makeCamera(1440, 844, 2.5), 1440, 844, null, null, []);
  const selectedEl = layer.children.find((el) => el.dataset["orbitId"] === "landmark-15");
  assert.ok(selectedEl && !selectedEl.hidden, "selected place must stay visible");
  const overviewCount = layer.children.filter((el) => el.dataset["placeKind"] === "office" && !el.hidden).length;

  ui.zoom = 4;
  position(makeCamera(1440, 844, 14), 1440, 844, null, null, []);
  const zoomedCount = layer.children.filter((el) => el.dataset["placeKind"] === "office" && !el.hidden).length;
  assert.ok(zoomedCount > overviewCount, `zooming in should reveal more places (${overviewCount} -> ${zoomedCount})`);
});
