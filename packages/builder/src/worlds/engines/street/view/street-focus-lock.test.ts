// A society that names a focus opens on that place and floor; locked, it stays there until the viewer unlocks it.
import assert from "node:assert/strict";
import { afterAll, beforeAll, test } from "vitest";
import { validateSociety, type Society } from "@noopolis/model";
import { berlinSociety } from "../../../../simulation/cities/index.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { streetFocusLock } from "./street-focus-lock.ts";
import type { StreetUi } from "./street-view-types.ts";

class StubEl {
  dataset: Record<string, string> = {};
  className = ""; type = ""; title = ""; textContent = "";
  children: StubEl[] = [];
  private click: (() => void) | undefined;
  append(...els: StubEl[]): void { this.children.push(...els); }
  replaceChildren(...els: StubEl[]): void { this.children = els; }
  setAttribute(name: string, value: string): void { this.dataset["attr:" + name] = value; }
  querySelector(): null { return null; }
  querySelectorAll(): StubEl[] { return []; }
  addEventListener(type: string, fn: () => void): void { if (type === "click") this.click = fn; }
  remove(): void {}
  press(): void { this.click?.(); }
}
const pane = new StubEl(), previous = globalThis.document;
beforeAll(() => { Object.assign(globalThis, { document: { createElementNS: () => new StubEl(), createElement: () => new StubEl() } }); });
afterAll(() => { Object.assign(globalThis, { document: previous }); });

const society = validateSociety(berlinSociety());
const { buildings } = cityMapScene(society, false, false);
const fresh = (): StreetUi => ({ focus: society.id, selected: null, yaw: 0, tilt: .4, zoom: 1, orbitPan: { x: 0, y: 0 }, cityAnchor: null });
const focused = (lock?: boolean): Society => ({ ...society, worldFocus: { place: "fernsehturm", ...(lock !== undefined && { lock }) } });

test("a locked focus opens on its place at its guests' floor and refuses the way out until unlocked, then locks again", () => {
  const ui = fresh(), reframed: [string, number][] = [];
  let released = 0;
  const lock = streetFocusLock(pane as unknown as HTMLElement, focused(true), ui, buildings, (id, floor) => reframed.push([id, floor]),
    () => released++, new AbortController().signal);
  assert.deepEqual([ui.focus, ui.cityFloorPlace, ui.cityFloor], ["fernsehturm", "fernsehturm", 2], "framed on the Sphere");
  assert.ok(lock.locked && lock.fixes(buildings.get("fernsehturm")) && lock.refuses(society.id) && !lock.refuses("fernsehturm"));
  const button = pane.children.at(-1)!;
  assert.equal(button.dataset["attr:aria-label"], "Show the city");
  button.press();
  assert.ok(!lock.locked && !lock.refuses(society.id) && !lock.fixes(buildings.get("fernsehturm")), "unlocked: the city is open");
  assert.equal(released, 1, "unlocking backs the view out to the city");
  assert.equal(button.dataset["attr:aria-label"], "Lock on Berliner Fernsehturm");
  ui.focus = society.id;
  button.press();
  assert.ok(lock.locked);
  assert.equal(released, 1);
  assert.deepEqual(reframed, [["fernsehturm", 2]], "locking again flies back to the Sphere");
  lock.release();
  assert.ok(!lock.locked, "following someone out of the place lets the lock go");
  assert.equal(button.dataset["attr:aria-label"], "Lock on Berliner Fernsehturm");
  assert.equal(released, 1, "without backing the view out");
});

test("an unlocked focus frames its place once; no focus leaves the view alone", () => {
  const ui = fresh();
  assert.equal(streetFocusLock(pane as unknown as HTMLElement, focused(), ui, buildings, () => {}, () => {}, new AbortController().signal).locked, false);
  assert.equal(ui.focus, "fernsehturm");
  ui.focus = society.id;
  streetFocusLock(pane as unknown as HTMLElement, focused(), ui, buildings, () => {}, () => {}, new AbortController().signal);
  assert.equal(ui.focus, society.id, "the viewer who left for the city is not pulled back");
  const plain = fresh();
  streetFocusLock(pane as unknown as HTMLElement, society, plain, buildings, () => {}, () => {}, new AbortController().signal);
  assert.deepEqual(plain, fresh());
});

test("a focus that names people frames them close once all of them stand in the world, and only once", () => {
  const ui = fresh(), shots: { at: readonly number[]; span?: number | undefined }[] = [];
  const people: Society = { ...society, worldFocus: { place: "fernsehturm", people: ["a", "b"] } };
  const lock = streetFocusLock(pane as unknown as HTMLElement, people, ui, buildings, () => {}, () => {}, new AbortController().signal);
  const spots = new Map<string, number[]>([["a", [10, 3, 20]]]);
  const pose = (id: string) => (spots.has(id) ? { at: spots.get(id) } : undefined);
  lock.opening(pose, (mark) => shots.push(mark));
  assert.equal(shots.length, 0, "waits until every named person has a pose");
  spots.set("b", [12, 3, 20]);
  lock.opening(pose, (mark) => shots.push(mark));
  lock.opening(pose, (mark) => shots.push(mark));
  assert.equal(shots.length, 1, "frames them once");
  assert.deepEqual(shots[0]!.at, [11, 3, 20], "on the middle of the group");
  assert.ok((shots[0]!.span ?? Infinity) < 5, "close enough to see their faces");
  ui.focus = society.id;
  const later: unknown[] = [];
  streetFocusLock(pane as unknown as HTMLElement, people, ui, buildings, () => {}, () => {}, new AbortController().signal)
    .opening(pose, (mark) => later.push(mark));
  assert.equal(later.length, 0, "a viewer who left for the city is not pulled back to them");
});

test("a queue focus leaves room for visitors in front of the staff", () => {
  const staff = society.people[0]!;
  const place = "fernsehturm";
  const shop = { ...society, worldFocus: { place }, people: [{ ...staff, teamIds: [place], stationary: true }],
    dynamics: { stocks: {}, queues: { queue: { at: place } }, probes: {}, rules: [], sources: {} } };
  const lock = streetFocusLock(pane as unknown as HTMLElement, shop, fresh(), buildings, () => {}, () => {}, new AbortController().signal);
  let span = 0;
  lock.opening(id => id === staff.id ? { at: [3, 0, 4] } : undefined, mark => { span = mark.span ?? 0; });
  assert.ok(span >= 8);
});
