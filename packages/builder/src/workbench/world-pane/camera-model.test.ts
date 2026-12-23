import { describe, it, expect } from "vitest";
import { addCamera, installCameraService, setDuty, type CameraHost } from "@noopolis/model";
import { DESIGNER, feedSpot, feedView, freeStill, mayEditStation, turn, watchRole, type FreeStill } from "./camera-model.ts";

const host = (): CameraHost => ({ teams: [{ id: "bank", name: "Bank" }, { id: "hall", name: "Hall" }], people: [{ id: "a", name: "A" }] });
const frame = { tick: 4, time: "09:00", agents: [{ id: "a", place: "bank", moving: false }, { id: "b", place: "hall", moving: false }, { id: "c", moving: true, to: "bank" }] };

describe("feedView", () => {
  it("shows the people the frame puts at the camera's place, and those arriving", () => {
    const h = host();
    installCameraService(h, "hall");
    const camera = addCamera(h, "bank");
    expect(feedView(h.cameras!, camera, "operator", frame)).toMatchObject({ kind: "live", here: ["a"], arriving: 1, tick: 4 });
  });
  it("denies a role that cannot watch and shows an off camera as offline", () => {
    const h = host();
    installCameraService(h, "hall");
    const camera = addCamera(h, "bank");
    expect(feedView(h.cameras!, camera, "public", frame)).toEqual({ kind: "denied" });
    camera.active = false;
    expect(feedView(h.cameras!, camera, "operator", frame)).toEqual({ kind: "offline" });
    camera.active = true;
    expect(feedView(h.cameras!, camera, "operator", null)).toEqual({ kind: "waiting" });
  });
  it("keeps a person's spot between frames", () => {
    expect(feedSpot("a", 0)).toEqual(feedSpot("a", 0));
    expect(feedSpot("a", 0)).not.toEqual(feedSpot("b", 1));
  });
});

describe("watchRole", () => {
  it("follows duty as it changes, with no reselection, and unassigned residents and the designer hold none", () => {
    const h = host();
    installCameraService(h, "hall");
    const service = h.cameras!;
    expect(watchRole(service, { kind: "resident", personId: "a" })).toBe("public");
    setDuty(h, "a", "operator");
    expect(watchRole(service, { kind: "resident", personId: "a" })).toBe("operator");
    setDuty(h, "a", null);
    expect(watchRole(service, { kind: "resident", personId: "a" })).toBe("public");
    expect(watchRole(service, DESIGNER)).toBe("public");
    expect(watchRole(service, { kind: "preview", role: "dispatcher" })).toBe("dispatcher");
  });
  it("lets only the designer edit the station", () => {
    expect(mayEditStation(DESIGNER)).toBe(true);
    expect(mayEditStation({ kind: "preview", role: "reporter" })).toBe(true);
    expect(mayEditStation({ kind: "resident", personId: "a" })).toBe(false);
  });
});

describe("map directions", () => {
  const east: readonly [number, number] = [1, 0], northEast: readonly [number, number] = [Math.SQRT1_2, Math.SQRT1_2];
  it("turn by the screen's own scale on each axis, so a short stretched map keeps true bearings", () => {
    expect(turn(east, null, 100, 50)).toBeCloseTo(Math.PI / 2, 9);
    expect(turn(northEast, { w: 100, h: 50 }, 100, 50)).toBeCloseTo(Math.PI / 4, 9);
    // The same plan squeezed into 100 by 25 pixels: north covers half the pixels east does, so the turn leans east.
    expect(turn(northEast, { w: 100, h: 25 }, 100, 50)).toBeGreaterThan(Math.PI / 4 + 0.3);
    expect(turn([0, 1], { w: 100, h: 25 }, 100, 50)).toBeCloseTo(0, 9);
  });
});

describe("freeStill", () => {
  const count = (...panes: DOMStringMap[]): number => panes.reduce<FreeStill>(freeStill, { camera: "", frames: 0 }).frames;
  const free = { camera: "sky" };
  it("counts drawn frames of one still, free city view", () => {
    expect(count(free, free, free)).toBe(2);
    expect(count(free, free, { camera: "elsewhere" })).toBe(0);
    expect(freeStill({ camera: "sky", frames: 3 }, undefined).frames).toBe(0);
  });
  it("never counts a still view of an open building, an eye in a room or a flight", () => {
    for (const held of [{ cutaway: "bank" }, { cameraLow: "" }, { cameraTransition: "to" }]) {
      const pane = { ...free, ...held };
      expect(count(pane, pane, pane, pane, pane, pane)).toBe(0);
      expect(count(pane, pane, free)).toBe(0);
    }
    expect(count({ ...free, cutaway: "" }, { ...free, cutaway: "" })).toBe(1);
  });
});
