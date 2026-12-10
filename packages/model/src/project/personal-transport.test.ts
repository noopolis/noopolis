import { describe, expect, it } from "vitest";
import {
  configurePersonalTransport, defaultPersonalTransport, personalVehicleLooks, readPersonalTransport, resolvePersonalVehicles,
} from "./personal-transport.ts";

describe("personal transport", () => {
  it("installs bicycles and cars on the city's own preset and look", () => {
    expect(defaultPersonalTransport()).toEqual({ vehicles: { bicycle: { look: "classic", preset: "city" }, car: { look: "city", preset: "city" } } });
    expect(Object.keys(defaultPersonalTransport({ bicycle: false }).vehicles)).toEqual(["car"]);
  });

  it("resolves rules from the defaults, then the city or the preset, then the project's own", () => {
    const [bike, car] = resolvePersonalVehicles({ vehicles: { bicycle: { preset: "city", rules: { speedKmh: 18 } }, car: { preset: "car-share" } } },
      { bicycle: { share: 0.33, speedKmh: 15 } });
    expect(bike).toMatchObject({ id: "bicycle", profile: "bike", share: 0.33, speedKmh: 18, paths: "cycleways-first", sharing: "private" });
    expect(car).toMatchObject({ id: "car", profile: "car", share: 0.04, sharing: "shared", parking: "lots-only", speedKmh: 24 });
  });

  it("keeps the looks apart from the rules", () => {
    const looks = personalVehicleLooks({ vehicles: { bicycle: { look: "omafiets" }, car: { look: "kei" }, scooter: {} } });
    expect(looks.bicycle?.model).toBe("omafiets");
    expect(looks.car?.carForm).toBe("kei");
    expect(looks.scooter).toBeUndefined();
  });

  it("refuses looks, presets and rules a vehicle does not have", () => {
    const project: { liveSession?: Record<string, unknown> } = {};
    expect(() => configurePersonalTransport(project, { vehicles: { car: { look: "omafiets" } } })).toThrow(/look/);
    expect(() => configurePersonalTransport(project, { vehicles: { bicycle: { preset: "car-share" } } })).toThrow(/preset/);
    expect(() => configurePersonalTransport(project, { vehicles: { car: { rules: { parking: "racks-only" } } } })).toThrow(/park/);
    expect(() => readPersonalTransport({ liveSession: { personalTransport: { vehicles: { tank: {} } } } })).toThrow();
    configurePersonalTransport(project, { vehicles: {} });
    expect(readPersonalTransport(project)).toEqual({ vehicles: {} });
  });
});
