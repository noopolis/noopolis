import { describe, it, expect } from "vitest";
import { addCamera, installCameraService, type CameraHost } from "@noopolis/model";
import { feedSpot, feedView } from "./camera-model.ts";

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
