import { describe, it, expect } from "vitest";
import { addCamera, installCameraService, setDuty, type CameraHost } from "@noopolis/model";
import { DESIGNER, feedSpot, feedView, mayEditStation, watchRole } from "./camera-model.ts";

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
