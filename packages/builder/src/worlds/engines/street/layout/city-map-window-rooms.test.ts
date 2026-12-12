import { describe, expect, it } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { cityById } from "./city-registry.ts";
import { closestOnSegment } from "./city-map-night-windows-geometry.ts";
import { roomMood, WINDOW_POSES, windowRooms } from "./city-map-window-rooms.ts";
import { roofHeight } from "./city-map-roof-model.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { pointInRing } from "../../../shared/layout/index.ts";

describe("windowRooms", () => {
  const map = cityMap("amsterdam"), city = cityById("amsterdam"), group = city.definition.night.windows.find((g) => g.rooms)!;
  const rooms = windowRooms(map), cited = new Map(group.rooms!.map(({ osm, at }) => [osm, city.projection.point(at)]));

  it("cites its source", () => {
    expect(group.source).toMatch(/OpenStreetMap/);
    expect(group.source).toMatch(/amenity=brothel/);
  });

  it("puts a room at nearly every cited OpenStreetMap point", () => {
    expect(rooms.length).toBeGreaterThanOrEqual(65);
    expect(rooms.length).toBeLessThanOrEqual(cited.size);
  });

  it("puts each room on the wall beside its cited point, of a house or shop", () => {
    for (const room of rooms) {
      const point = cited.get(room.osm)!, building = map.buildings[room.building]!, ring = building.rings[0]!;
      expect(["house", "shop"]).toContain(building.use);
      const c = closestOnSegment(point, [ring[room.edge]!, ring[(room.edge + 1) % ring.length]!]);
      expect(Math.hypot(c[0] - point[0], c[1] - point[1]), room.id).toBeLessThanOrEqual(3);
      expect(Math.hypot(room.x - point[0], room.z - point[1]), room.id).toBeLessThanOrEqual(5);
    }
  });

  it("stays on the cited streets: none on Trompetterssteeg, none by the Singel", () => {
    const names = new Set(group.streets);
    expect(names.has("Trompetterssteeg") || names.has("Trompettersteeg")).toBe(false);
    for (const street of ["Singel", "Spuistraat", "Oude Nieuwstraat", "Korte Kolksteeg"]) expect(names.has(street)).toBe(false);
    const trompetter = map.ways.filter((way) => way.name === "Trompetterssteeg").flatMap((way) => way.points);
    for (const room of rooms) for (const p of trompetter) expect(Math.hypot(room.x - p[0], room.z - p[1]), room.id).toBeGreaterThan(1.5);
  });

  it("opens a ground-floor door inside its wall, facing out of the building", () => {
    for (const room of rooms) {
      const ring = map.buildings[room.building]!.rings[0]!;
      expect(pointInRing([room.x - room.nx * 0.3, room.z - room.nz * 0.3], ring), room.id).toBe(true);
      expect(pointInRing([room.x + room.nx * 0.3, room.z + room.nz * 0.3], ring), room.id).toBe(false);
      expect(room.sill).toBeGreaterThan(room.floor);
      expect(room.head).toBeGreaterThan(room.sill + 1);
      expect(room.half).toBeLessThan(room.bay / 2);
      expect(Math.hypot(room.nx, room.nz)).toBeCloseTo(1);
      expect(room.nx * room.ax + room.nz * room.az).toBeCloseTo(0);
    }
  });

  it("raises each door's wall over its head where the roof behind the wall stands that high", () => {
    let checked = 0;
    for (const room of rooms) {
      const model = map.buildings[room.building]!.roofModel;
      if (!model) continue;
      for (const side of [-0.8, 0, 0.8]) {
        const x = room.x + room.ax * room.half * side, z = room.z + room.az * room.half * side;
        const top = (d: number): number => GROUND_Y + roofHeight(model, x - room.nx * d, z - room.nz * d);
        if (top(0.06) <= room.head) continue;
        checked++;
        expect(top(0), room.id).toBeGreaterThan(room.head);
      }
    }
    expect(checked).toBeGreaterThan(150);
  });

  it("is seeded: the same rooms, poses and curtains every time, about a third drawn", () => {
    expect(rooms.map((room) => ({ ...room, ...roomMood(room.id) }))).toEqual(rooms);
    const drawn = rooms.filter((room) => room.drawn).length / rooms.length;
    expect(drawn).toBeGreaterThan(0.15);
    expect(drawn).toBeLessThan(0.45);
    expect(new Set(rooms.map((room) => room.pose)).size).toBeGreaterThanOrEqual(WINDOW_POSES.length - 2);
  });
});
