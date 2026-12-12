import { describe, expect, it } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { windowRooms } from "./city-map-window-rooms.ts";
import { crowdWindowPoses, redWindowFigures, staffAtWindows, windowDress } from "./red-window-figures.ts";

describe("redWindowFigures", () => {
  const map = cityMap("amsterdam"), figures = redWindowFigures(map);

  it("puts one figure in each open room, behind the glass, none behind a drawn curtain", () => {
    expect(figures.length).toBe(windowRooms(map).filter((room) => !room.drawn).length);
    for (const { at, room } of figures) {
      expect(room.drawn).toBe(false);
      expect((at[0] - room.x) * room.nx + (at[2] - room.z) * room.nz).toBeLessThan(-0.15);
      expect(at[1]).toBe(room.sill);
    }
  });

  it("dresses, poses and lights staff posted at a window as that window's figure", () => {
    const figure = figures[0]!, [staff, other] = staffAtWindows([{ id: "anna", window: figure.id }, { id: "bob" }], figures);
    expect(staff).toMatchObject({ id: "anna", at: figure.at, heading: figure.heading, roomLight: 5, dressed: windowDress(figure.id) });
    expect(other).toEqual({ id: "bob" });
  });

  it("fills the windows from 19:00 to 03:00 only, except those named staff took", () => {
    expect(crowdWindowPoses(figures, new Set(), 22 * 60)).toHaveLength(figures.length);
    expect(crowdWindowPoses(figures, new Set(), 2 * 60)).toHaveLength(figures.length);
    expect(crowdWindowPoses(figures, new Set(), 10 * 60)).toHaveLength(0);
    expect(crowdWindowPoses(figures, new Set([figures[0]!.id]), 22 * 60)).toHaveLength(figures.length - 1);
  });

  it("poses each by her room, each pose its own act, lit by the room's lamp", () => {
    const acts = { doorway: "doorway", lean: "lean", phone: "scroll", stool: "scroll", mirror: "mirror", knock: "knock", chat: "chat", curtain: "curtain" };
    for (const pose of crowdWindowPoses(figures, new Set(), 22 * 60)) {
      const { room } = figures.find((figure) => figure.id === pose.id)!;
      expect(pose.posture).toBe(room.pose === "stool" ? "seated" : "standing");
      expect((pose["rest"] as { act?: string } | undefined)?.act).toBe(acts[room.pose]);
      expect(pose["roomLight"]).toBe(5);
    }
  });

  it("stands each figure inside her own room, behind the glass", () => {
    for (const { at, room } of figures) {
      const dx = at[0] - room.x, dz = at[2] - room.z, behind = -(dx * room.nx + dz * room.nz), along = dx * room.ax + dz * room.az;
      expect(behind).toBeGreaterThan(0.1);
      expect(Math.abs(along)).toBeLessThanOrEqual(room.half + 0.25);
    }
  });

  it("dresses each as an adult woman in an opaque bra and briefs", () => {
    for (const { id } of figures) {
      const { profile, clothes } = windowDress(id);
      expect(profile.presents).toBe("woman");
      expect(profile.years).toBeGreaterThanOrEqual(21);
      expect(profile.years).toBeLessThanOrEqual(45);
      expect(clothes.top).toBe("bra");
      expect(clothes.legs).toBe("briefs");
      expect(windowDress(id)).toEqual(windowDress(id));
    }
  });
});
