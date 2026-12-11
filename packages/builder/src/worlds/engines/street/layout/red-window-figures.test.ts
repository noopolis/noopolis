import { describe, expect, it } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { windowRooms } from "./city-map-window-rooms.ts";
import { crowdWindowPoses, redWindowFigures, windowDress } from "./red-window-figures.ts";

describe("redWindowFigures", () => {
  const map = cityMap("amsterdam"), figures = redWindowFigures(map);

  it("puts one figure in each open room, behind the glass, none behind a drawn curtain", () => {
    expect(figures.length).toBe(windowRooms(map).filter((room) => !room.drawn).length);
    for (const { at, room } of figures) {
      expect(room.drawn).toBe(false);
      expect((at[0] - room.x) * room.nx + (at[2] - room.z) * room.nz).toBeLessThan(-0.2);
      expect(at[1]).toBe(room.sill);
    }
  });

  it("fills the windows from 19:00 to 03:00 only, except those named staff took", () => {
    expect(crowdWindowPoses(figures, new Set(), 22 * 60)).toHaveLength(figures.length);
    expect(crowdWindowPoses(figures, new Set(), 2 * 60)).toHaveLength(figures.length);
    expect(crowdWindowPoses(figures, new Set(), 10 * 60)).toHaveLength(0);
    expect(crowdWindowPoses(figures, new Set([figures[0]!.id]), 22 * 60)).toHaveLength(figures.length - 1);
  });

  it("poses each by her room: seated on the stool, a phone, the curtain, or standing", () => {
    for (const pose of crowdWindowPoses(figures, new Set(), 22 * 60)) {
      const { room } = figures.find((figure) => figure.id === pose.id)!;
      expect(pose.posture).toBe(room.pose === "stool" ? "seated" : "standing");
      const act = room.pose === "phone" ? "scroll" : room.pose === "curtain" ? "curtain" : undefined;
      expect((pose["rest"] as { act?: string } | undefined)?.act).toBe(act);
    }
  });

  it("dresses each as an adult woman in an opaque bra and briefs", () => {
    for (const { id } of figures) {
      const { profile, clothes } = windowDress(id);
      expect(profile.presents).toBe("woman");
      expect(profile.years).toBeGreaterThanOrEqual(23);
      expect(profile.years).toBeLessThanOrEqual(45);
      expect(clothes.top).toBe("bra");
      expect(clothes.legs).toBe("briefs");
      expect(windowDress(id)).toEqual({ profile, clothes });
    }
  });
});
