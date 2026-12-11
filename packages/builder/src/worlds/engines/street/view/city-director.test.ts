// The real-map tour as the viewer meets it: a caption only over a landed shot of its subject, a subject the camera
// cannot see skipped, the clock slowed while it plays, and only a deliberate act (a drag, Escape, Stop) ending it,
// never a stray click; no card over a story that opens on its subject and nothing over the world builder. Run on the real Amsterdam frame of city-moments.fixture.json, over a stub page.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, test, vi } from "vitest";
import { cityDirector } from "./city-director.ts";
import { amsterdamMoments } from "./city-moments-test-support.ts";
import type { MomentSubject } from "./city-moments.ts";
import type { StreetUi } from "./street-view-types.ts";

type Listener = (event: StubEvent) => void;
interface StubEvent { type?: string; target?: StubElement; clientX?: number; clientY?: number; key?: string; detail?: unknown;
  defaultPrevented?: boolean; preventDefault?(): void; stopPropagation?(): void }

class StubElement {
  tagName: string;
  className = "";
  type = "";
  hidden = false;
  textContent = "";
  dataset: Record<string, string> = {};
  children: StubElement[] = [];
  parent: StubElement | null = null;
  listeners = new Map<string, Listener[]>();
  constructor(tag: string, className = "") { this.tagName = tag.toUpperCase(); this.className = className; }
  append(...nodes: StubElement[]): void { for (const node of nodes) { node.parent = this; this.children.push(node); } }
  remove(): void { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); this.parent = null; }
  setAttribute(): void {}
  addEventListener(type: string, fn: Listener): void { this.listeners.set(type, [...this.listeners.get(type) ?? [], fn]); }
  click(): void { for (const fn of this.listeners.get("click") ?? []) fn({ type: "click", target: this }); }
  matches(selector: string): boolean {
    return selector.split(",").map(s => s.trim()).some(s => s === this.tagName.toLowerCase() || (s.startsWith(".") && this.className.split(" ").includes(s.slice(1))));
  }
  querySelector(selector: string): StubElement | null {
    for (const child of this.children) { const hit = child.matches(selector) ? child : child.querySelector(selector); if (hit) return hit; }
    return null;
  }
  contains(node: StubElement): boolean { for (let n: StubElement | null = node; n; n = n.parent) if (n === this) return true; return false; }
  closest(selector: string): StubElement | null { return this.matches(selector) ? this : this.parent?.closest(selector) ?? null; }
}

const fixture: unknown = JSON.parse(readFileSync(new URL("./city-moments.fixture.json", import.meta.url), "utf8"));
const { project, transit } = await amsterdamMoments();
const saved = { window: globalThis.window, document: globalThis.document, CustomEvent: globalThis.CustomEvent, Element: globalThis.Element, Node: globalThis.Node };
let windowListeners: Map<string, Listener[]>, sent: StubEvent[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
  windowListeners = new Map();
  sent = [];
  const stubWindow = {
    addEventListener(type: string, fn: Listener) { windowListeners.set(type, [...windowListeners.get(type) ?? [], fn]); },
    dispatchEvent(event: StubEvent) { sent.push(event); return true; },
    setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
    clearInterval: (id: number) => clearInterval(id),
  };
  Object.assign(globalThis, {
    window: stubWindow, Element: StubElement, Node: StubElement,
    document: { createElement: (tag: string) => new StubElement(tag), querySelector: () => null },
    CustomEvent: class { type: string; detail: unknown; constructor(type: string, init?: { detail?: unknown }) { this.type = type; this.detail = init?.detail; } },
  });
});
afterEach(() => { vi.useRealTimers(); Object.assign(globalThis, saved); });

interface Setup { visible?: (subject: MomentSubject) => boolean; ui?: StreetUi; offer?: boolean; focused?: boolean }
function setup({ visible = () => true, ui = { cityTourPlaying: true } as StreetUi, offer = false, focused = false }: Setup = {}) {
  const pane = new StubElement("div", "orbit-pane"), space = new StubElement("div", "orbit-space"), canvas = new StubElement("canvas", "world-canvas");
  space.append(canvas);
  pane.append(space);
  const aims: string[] = [], controller = new AbortController();
  const society = focused ? { ...project, worldFocus: { place: project.teams[0]?.id ?? "", lock: false } } : project;
  const director = cityDirector({ pane: pane as unknown as HTMLElement, ui, project: society, transit, offer, signal: controller.signal,
    follow: { follow: entry => aims.push(entry.id), stop: () => {} }, look: subject => aims.push(subject.id), visible,
    flying: () => false, drawn: () => true });
  director.frame(fixture);
  const caption = pane.querySelector(".city-story-caption"), end = pane.querySelector(".city-story-stop"), card = pane.querySelector(".city-story-card");
  assert.ok(caption && card);
  const fire = (type: string, event: StubEvent): StubEvent => {
    const full: StubEvent = { type, defaultPrevented: false, preventDefault() { full.defaultPrevented = true; }, stopPropagation() {}, ...event };
    for (const fn of windowListeners.get(type) ?? []) fn(full);
    return full;
  };
  return { director, pane, canvas, caption, card, end, aims, fire, dispose: () => controller.abort() };
}
const paces = (): unknown[] => sent.filter(e => e.type === "noopolis:tour-pace").map(e => (e.detail as { speed: number | null }).speed);

test("the tour slows the clock while it plays and tells a moment only once the camera has landed on it", () => {
  const { director, caption, pane, aims, dispose } = setup();
  assert.equal(director.active, true);
  assert.deepEqual(paces(), [10], "the clock slows so a tram's stop lasts long enough to watch");
  assert.ok(aims.length > 0, "the camera heads for the first moment's subject");
  assert.equal(caption.hidden, true, "no caption while the camera is on its way");
  assert.equal(pane.dataset["tourFraming"], "flying");
  vi.advanceTimersByTime(1000);
  assert.equal(pane.dataset["tourFraming"], "framed");
  assert.equal(caption.hidden, false);
  assert.ok(caption.textContent.length > 0);
  dispose();
  assert.deepEqual(paces(), [10, null], "leaving the world gives the viewer's speed back");
});

test("a stray click on the world neither ends the tour nor reaches what it hit", () => {
  const { director, canvas, fire, dispose } = setup();
  fire("pointerdown", { target: canvas, clientX: 400, clientY: 300 });
  fire("pointermove", { target: canvas, clientX: 403, clientY: 301 });
  fire("pointerup", { target: canvas, clientX: 403, clientY: 301 });
  const click = fire("click", { target: canvas, clientX: 403, clientY: 301 });
  assert.equal(director.active, true);
  assert.equal(click.defaultPrevented, true, "the click does not open a building or pick a walker");
  fire("keydown", { target: canvas, key: " " });
  assert.equal(director.active, true, "a key that is not Escape or an arrow leaves it playing");
  dispose();
});

test("a drag, Escape or the Stop button ends the tour and hands the camera back", () => {
  const drag = setup();
  drag.fire("pointerdown", { target: drag.canvas, clientX: 400, clientY: 300 });
  drag.fire("pointermove", { target: drag.canvas, clientX: 420, clientY: 300 });
  assert.equal(drag.director.active, false);
  assert.equal(drag.pane.dataset["tour"], "stopped");
  assert.deepEqual(paces(), [10, null]);
  drag.dispose();
  const key = setup();
  key.fire("keydown", { target: key.canvas, key: "Escape" });
  assert.equal(key.director.active, false);
  key.dispose();
  const button = setup();
  assert.ok(button.end, "the strip offers a Stop button");
  button.end.click();
  assert.equal(button.director.active, false);
  button.dispose();
});

test("a subject the landed camera cannot see is skipped without a caption", () => {
  const { pane, caption, dispose } = setup({ visible: () => false });
  vi.advanceTimersByTime(800);
  const first = pane.dataset["tourSubject"];
  assert.equal(pane.dataset["tourFraming"], "searching");
  assert.equal(caption.hidden, true, "nothing is told over a shot that does not show it");
  vi.advanceTimersByTime(1600);
  assert.notEqual(pane.dataset["tourSubject"], first, "the tour moves on to another moment");
  assert.equal(caption.hidden, true);
  dispose();
});

test("a city opened new offers the tour, a story that opens on its subject does not", () => {
  const city = setup({ offer: true, ui: { cityTourOffer: true } as StreetUi });
  vi.advanceTimersByTime(800);
  assert.equal(city.card.hidden, false, "the whole city in view: the card offers the tour");
  assert.equal(city.pane.dataset["tour"], "offer");
  city.dispose();
  const story = setup({ offer: true, focused: true, ui: { cityTourOffer: true } as StreetUi });
  vi.advanceTimersByTime(5000);
  assert.equal(story.card.hidden, true, "no card over the café, flat or newsroom the story opens on");
  assert.equal(story.pane.dataset["tour"], undefined);
  story.dispose();
});

test("the world builder pauses the world: no tour plays or is offered over it", () => {
  const mode = (name: string): void => {
    const event = new CustomEvent("noopolis:world-mode", { detail: { mode: name } }) as unknown as StubEvent;
    for (const fn of windowListeners.get("noopolis:world-mode") ?? []) fn(event);
  };
  const offered = setup({ offer: true, ui: { cityTourOffer: true } as StreetUi });
  mode("edit");
  vi.advanceTimersByTime(5000);
  assert.equal(offered.card.hidden, true, "the card waits while the builder is open");
  mode("live");
  vi.advanceTimersByTime(800);
  assert.equal(offered.card.hidden, false, "and offers the tour once the world plays again");
  mode("edit");
  assert.equal(offered.card.hidden, true, "opening the builder takes the card away");
  offered.dispose();
  const touring = setup();
  assert.equal(touring.director.active, true);
  mode("edit");
  assert.equal(touring.director.active, false, "the builder stops a playing tour");
  touring.dispose();
  const building = setup({ ui: { cityTourPlaying: true, worldBuilderOpen: true } as StreetUi });
  assert.equal(building.director.active, false, "a view mounted under the builder does not pick the tour up");
  building.dispose();
});
