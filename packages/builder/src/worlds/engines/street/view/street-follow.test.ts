import assert from "node:assert/strict";
import { test } from "vitest";
import type { Society } from "@noopolis/model";
import { plainDressing } from "../../../core/index.ts";
import { sceneCamera } from "../../../shared/layout/index.ts";
import { streetFollow } from "./street-follow.ts";
import type { ActorPose, FollowEntry, FrameTarget, StreetUi } from "./street-view-types.ts";

class StubElement {
  tagName: string;
  className = "";
  type = "";
  hidden = false;
  title = "";
  textContent = "";
  dataset: Record<string, string> = {};
  attrs = new Map<string, string>();
  children: StubElement[] = [];
  parent: StubElement | null = null;
  listeners = new Map<string, Array<(event: unknown) => void>>();
  constructor(tag: string) { this.tagName = tag.toUpperCase(); }
  append(...nodes: StubElement[]): void {
    for (const node of nodes) { node.parent = this; this.children.push(node); }
  }
  after(node: StubElement): void {
    if (!this.parent) return;
    node.parent = this.parent;
    this.parent.children.push(node);
  }
  remove(): void {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter(c => c !== this);
    this.parent = null;
  }
  setAttribute(name: string, value: string): void { this.attrs.set(name, value); }
  getAttribute(name: string): string | null { return this.attrs.get(name) ?? null; }
  querySelectorAll(): StubElement[] { return []; }
  addEventListener(type: string, fn: (event: unknown) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }
  click(): void {
    for (const fn of this.listeners.get("click") ?? []) fn({});
  }
  focus(): void {}
  closest(): null { return null; }
}

function setupFollow(poses: Map<string, ActorPose>) {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevCustomEvent = globalThis.CustomEvent;
  const events: unknown[] = [];
  const winListeners = new Map<string, Array<(event: unknown) => void>>();
  class StubCustomEvent {
    type: string;
    detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) { this.type = type; this.detail = init?.detail; }
  }
  const doc = { createElementNS: (_ns: string, tag: string) => new StubElement(tag), createElement: (tag: string) => new StubElement(tag) };
  const win = {
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      const list = winListeners.get(type) ?? [];
      list.push(fn);
      winListeners.set(type, list);
    },
    dispatchEvent: (event: { type: string }) => {
      events.push(event);
      for (const fn of winListeners.get(event.type) ?? []) fn(event);
      return true;
    },
  };
  Object.assign(globalThis, { window: win, document: doc, CustomEvent: StubCustomEvent });
  const pane = new StubElement("div");
  const finderButton = new StubElement("button");
  pane.append(finderButton);
  const ui: StreetUi = {
    focus: "soc-1",
    selected: null,
    yaw: 0,
    tilt: .5,
    zoom: 1,
    orbitPan: { x: 0, y: 0 },
    cityAnchor: null,
    cityTarget: null,
    cityFloorPlace: null,
    cityFloor: 0,
    cityPlan: false,
  };
  const project: Society = {
    id: "soc-1",
    name: "Test Ward",
    kind: "society",
    people: [{ id: "alice", name: "Alice" }, { id: "bob", name: "Bob" }],
    teams: [],
    outdoorPlaces: [],
  } as unknown as Society;
  const framed: FrameTarget[] = [];
  const inspected: string[] = [];
  let draws = 0;
  const abort = new AbortController();
  const follow = streetFollow(pane as unknown as HTMLElement, finderButton as unknown as HTMLElement, project, ui, {
    trackingPose: (entry: FollowEntry) => poses.get(entry.vehicleId || entry.id),
  }, {
    begin: () => {},
    start: (mark) => { framed.push(mark); },
    cancel: () => {},
    draw: () => { draws++; },
    inspect: (id) => { inspected.push(id); },
    signal: abort.signal,
    dressing: plainDressing,
  });
  const followRoot = pane.children.find(c => c.className === "street-follow")!;
  const hintButton = pane.children.find(c => c.className === "street-follow-hint")!;
  const mainButton = followRoot.children.find(c => c.className === "street-follow-main")!;
  const stopButton = followRoot.children.find(c => c.className === "street-follow-stop")!;
  const label = mainButton.children.find(c => c.className === "street-follow-label")!;
  const cleanup = () => {
    abort.abort();
    Object.assign(globalThis, { window: prevWindow, document: prevDocument, CustomEvent: prevCustomEvent });
  };
  return { pane, followRoot, hintButton, mainButton, stopButton, label, ui, follow, framed, inspected, getDraws: () => draws, win, CustomEvent: StubCustomEvent, cleanup };
}

test("streetFollow opens cutaway indoors, tracks floor changes, closes outside and restores on stop", () => {
  const poses = new Map<string, ActorPose>();
  const { hintButton, label, ui, follow, framed, getDraws, cleanup } = setupFollow(poses);
  try {
    // 1. Inside home on floor 0: automatically opens the home cutaway on floor 0
    poses.set("alice", { at: [2, 0, 3], scale: .8, inside: { id: "home-bldg", floor: 0 } });
    follow.follow({ id: "alice", name: "Alice", type: "agent" });
    assert.equal(follow.active, true);
    assert.equal(framed.length, 1);
    assert.equal(ui.cityTarget, "home-bldg");
    assert.equal(hintButton.hidden, true);
    assert.equal(ui.cityFloorPlace, "home-bldg");
    assert.equal(ui.cityFloor, 0);
    assert.deepEqual(ui.cityAnchor, [2, .55 * .8, 3]);
    assert.deepEqual(follow.agentPoint(), [2, .55 * .8, 3]);

    // Explicitly dismissing the interior while following closes it and exposes the reopen hint
    ui.cityTarget = null;
    follow.dismissInterior();
    follow.sync();
    assert.equal(ui.cityTarget, null);
    assert.equal(follow.agentPoint(), undefined);
    assert.equal(hintButton.hidden, false);
    assert.equal(hintButton.textContent, "Alice is inside: show interior");

    // Clicking the hint reopens the interior and hides the hint
    hintButton.click();
    assert.equal(ui.cityTarget, "home-bldg");
    assert.deepEqual(follow.agentPoint(), [2, .55 * .8, 3]);
    assert.equal(hintButton.hidden, true);
    assert.equal(getDraws(), 1);

    // 2. Walking out onto the street closes the previously opened interior
    poses.set("alice", { at: [6, 0, 5], scale: 1 });
    assert.equal(follow.sync(), true);
    assert.equal(ui.cityTarget, null);
    assert.equal(hintButton.hidden, true);
    assert.deepEqual(ui.cityAnchor, [6, .55, 5]);
    assert.equal(label.textContent, "Following Alice");

    // 3. Riding in a bus/car/tram across the city
    poses.set("alice", { at: [24, 0, 11], scale: 1, offstage: false });
    assert.equal(follow.sync(), true);
    assert.equal(ui.cityTarget, null);
    assert.equal(hintButton.hidden, true);
    assert.deepEqual(ui.cityAnchor, [24, .55, 11]);
    assert.equal(label.textContent, "Following Alice");

    // 4. Entering workplace on floor 2 automatically opens the workplace cutaway on floor 2
    poses.set("alice", { at: [40, 5.2, 18], scale: .8, inside: { id: "work-bldg", floor: 2 } });
    assert.equal(follow.sync(), true);
    assert.equal(ui.cityTarget, "work-bldg");
    assert.equal(hintButton.hidden, true);
    assert.equal(ui.cityFloorPlace, "work-bldg");
    assert.equal(ui.cityFloor, 2);
    assert.deepEqual(ui.cityAnchor, [40, 5.2 + .55 * .8, 18]);

    // Following stairs/lift down to floor 1 updates the open cutaway floor live
    poses.set("alice", { at: [40, 2.6, 18], scale: .8, inside: { id: "work-bldg", floor: 1 } });
    assert.equal(follow.sync(), true);
    assert.equal(ui.cityTarget, "work-bldg");
    assert.equal(ui.cityFloorPlace, "work-bldg");
    assert.equal(ui.cityFloor, 1);

    // 5. Stopping follow restores the building cleanly and clears agentPoint
    const drawsBeforeStop = getDraws();
    follow.stop();
    assert.equal(follow.active, false);
    assert.equal(ui.cityTarget, null);
    assert.equal(follow.agentPoint(), undefined);
    assert.equal(getDraws(), drawsBeforeStop + 1);
  } finally {
    cleanup();
  }
});

test("streetFollow persists across selection changes and Session Activity until explicitly stopped or switched", () => {
  const poses = new Map<string, ActorPose>([
    ["alice", { at: [4, 0, 6], scale: 1 }],
    ["bob", { at: [20, 0, 14], scale: 1 }],
  ]);
  const { pane, followRoot, mainButton, stopButton, label, follow, inspected, win, CustomEvent, cleanup } = setupFollow(poses);
  try {
    follow.select({ id: "alice", name: "Alice", type: "agent" });
    follow.follow();
    assert.equal(follow.active, true);
    assert.equal(pane.dataset["following"], "alice");
    assert.equal(followRoot.hidden, false);
    assert.equal(followRoot.dataset["active"], "true");
    assert.equal(stopButton.hidden, false);
    assert.equal(label.textContent, "Following Alice");

    // Opening Session Activity or World Builder clears selection, but follow stays active.
    follow.select(null);
    assert.equal(follow.active, true);
    assert.equal(pane.dataset["following"], "alice");
    assert.equal(followRoot.hidden, false);
    assert.equal(label.textContent, "Following Alice");

    // Clicking the active Following banner re-opens the followed agent in the Inspector.
    mainButton.click();
    assert.deepEqual(inspected, ["alice"]);
    assert.equal(follow.active, true);

    // Selecting another agent updates selection without dropping camera follow.
    follow.select({ id: "bob", name: "Bob", type: "agent" });
    assert.equal(follow.active, true);
    assert.equal(pane.dataset["following"], "alice");
    assert.equal(label.textContent, "Following Alice");

    // Switching follow target via Inspector Follow button moves tracking to Bob.
    win.dispatchEvent(new CustomEvent("noopolis:follow-agent", { detail: { id: "bob", name: "Bob" } }));
    assert.equal(follow.active, true);
    assert.equal(pane.dataset["following"], "bob");
    assert.equal(label.textContent, "Following Bob");

    // Clicking the explicit Stop button in the HUD stops tracking.
    stopButton.click();
    assert.equal(follow.active, false);
    assert.equal(pane.dataset["following"], undefined);
    assert.equal(followRoot.dataset["active"], "false");
    assert.equal(stopButton.hidden, true);
    assert.equal(label.textContent, "Follow Bob");
  } finally {
    cleanup();
  }
});

test("orbiting while following an agent keeps the agent centered on screen and keeps follow active", () => {
  const poses = new Map<string, ActorPose>([
    ["alice", { at: [34, 2.6, -22], scale: 1, inside: { id: "work-bldg", floor: 1 } }],
  ]);
  const { pane, ui, follow, cleanup } = setupFollow(poses);
  try {
    follow.follow({ id: "alice", name: "Alice", type: "agent" });
    assert.equal(follow.active, true);
    assert.equal(pane.dataset["following"], "alice");
    assert.deepEqual(ui.cityAnchor, [34, 2.6 + 0.55, -22]);
    ui.orbitPan = { x: 0, y: 0 };

    const bounds = [-80, 80, -80, 80] as const;
    const w = 1200, h = 760;
    for (const [yaw, tilt] of [[-0.9, 0.45], [0.6, 0.85], [2.1, 0.3], [-2.4, 0.72]] as const) {
      ui.yaw = yaw;
      ui.tilt = tilt;
      const cam = sceneCamera(bounds, 12, ui, w, h, false, ui.cityAnchor);
      const projected = cam.project(ui.cityAnchor!);
      assert.equal(follow.active, true);
      assert.equal(pane.dataset["following"], "alice");
      assert.ok(Math.abs(projected.x - w / 2) < 1e-6 && Math.abs(projected.y - h / 2) < 1e-6,
        JSON.stringify({ yaw, tilt, projected }));
    }
  } finally {
    cleanup();
  }
});

test("the follow chip names the person, never their id, whatever name the caller hands over", () => {
  const { follow, stopButton, label, win, CustomEvent, cleanup } = setupFollow(new Map([["bob", { at: [20, 0, 14], scale: 1 }]]));
  try {
    follow.follow({ id: "bob", name: "bob", type: "agent" });
    assert.equal(label.textContent, "Following Bob");
    assert.equal(stopButton.getAttribute("aria-label"), "Stop following Bob");
    follow.stop();
    win.dispatchEvent(new CustomEvent("noopolis:follow-agent", { detail: { id: "bob" } }));
    assert.equal(label.textContent, "Following Bob");
  } finally {
    cleanup();
  }
});
