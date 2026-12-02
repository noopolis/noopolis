import assert from "node:assert/strict";
import { test } from "vitest";
import type { Society } from "@noopolis/model";
import { plainDressing } from "../../../contract/dressing.ts";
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
  addEventListener(): void {}
  focus(): void {}
  closest(): null { return null; }
}

function setupFollow(poses: Map<string, ActorPose>) {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevCustomEvent = globalThis.CustomEvent;
  const events: unknown[] = [];
  class StubCustomEvent {
    type: string;
    detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) { this.type = type; this.detail = init?.detail; }
  }
  const doc = { createElement: (tag: string) => new StubElement(tag) };
  const win = {
    addEventListener: () => {},
    dispatchEvent: (event: unknown) => { events.push(event); return true; },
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
    people: [{ id: "alice", name: "Alice" }],
    teams: [],
    outdoorPlaces: [],
  } as unknown as Society;
  const framed: FrameTarget[] = [];
  const abort = new AbortController();
  const follow = streetFollow(pane as unknown as HTMLElement, finderButton as unknown as HTMLElement, project, ui, {
    trackingPose: (entry: FollowEntry) => poses.get(entry.vehicleId || entry.id),
  }, {
    begin: () => {},
    start: (mark) => { framed.push(mark); },
    cancel: () => {},
    signal: abort.signal,
    dressing: plainDressing,
  });
  const followButton = pane.children.find(c => c.className === "street-follow")!;
  const label = followButton.children.find(c => c.tagName === "SPAN")!;
  const cleanup = () => {
    abort.abort();
    Object.assign(globalThis, { window: prevWindow, document: prevDocument, CustomEvent: prevCustomEvent });
  };
  return { pane, label, ui, follow, framed, cleanup };
}

test("streetFollow stays continuous from home indoors through walking and riding to a multi-floor destination", () => {
  const poses = new Map<string, ActorPose>();
  const { label, ui, follow, framed, cleanup } = setupFollow(poses);
  try {
    // 1. Inside home on floor 0
    poses.set("alice", { at: [2, 0, 3], scale: .8, inside: { id: "home-bldg", floor: 0 } });
    follow.follow({ id: "alice", name: "Alice", type: "agent" });
    assert.equal(follow.active, true);
    assert.equal(framed.length, 1);
    assert.equal(ui.cityTarget, "home-bldg");
    assert.equal(ui.cityFloorPlace, "home-bldg");
    assert.equal(ui.cityFloor, 0);
    assert.deepEqual(ui.cityAnchor, [2, .55 * .8, 3]);

    // 2. Walking out onto the street
    poses.set("alice", { at: [6, 0, 5], scale: 1 });
    assert.equal(follow.sync(), true);
    assert.equal(ui.cityTarget, null);
    assert.deepEqual(ui.cityAnchor, [6, .55, 5]);
    assert.equal(label.textContent, "Following Alice");

    // 3. Riding in a bus/car/tram across the city
    poses.set("alice", { at: [24, 0, 11], scale: 1, offstage: false });
    assert.equal(follow.sync(), true);
    assert.equal(ui.cityTarget, null);
    assert.deepEqual(ui.cityAnchor, [24, .55, 11]);
    assert.equal(label.textContent, "Following Alice");

    // 4. Entering workplace on floor 2 (syncs building target, floor place and floor index)
    poses.set("alice", { at: [40, 5.2, 18], scale: .8, inside: { id: "work-bldg", floor: 2 } });
    assert.equal(follow.sync(), true);
    assert.equal(ui.cityTarget, "work-bldg");
    assert.equal(ui.cityFloorPlace, "work-bldg");
    assert.equal(ui.cityFloor, 2);
    assert.deepEqual(ui.cityAnchor, [40, 5.2 + .55 * .8, 18]);

    // 5. Taking stairs down to floor 1 inside the same building
    poses.set("alice", { at: [40, 2.6, 18], scale: .8, inside: { id: "work-bldg", floor: 1 } });
    assert.equal(follow.sync(), true);
    assert.equal(ui.cityTarget, "work-bldg");
    assert.equal(ui.cityFloorPlace, "work-bldg");
    assert.equal(ui.cityFloor, 1);
  } finally {
    cleanup();
  }
});
