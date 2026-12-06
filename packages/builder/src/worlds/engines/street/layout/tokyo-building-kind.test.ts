import { describe, expect, it } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { classifyTokyoBuilding, isBuriedCableZone, isViaductCorridor, tokyoPlaceLook, tokyoZoneAt } from "./tokyo-building-kind.ts";

describe("tokyo-building-kind", () => {
  const map = cityMap("tokyo");
  const drawn = map.buildings.filter((b) => !b.outline && !b.hidden);

  it("maps key Tokyo landmarks to their real urban zones", () => {
    expect(tokyoZoneAt(-43, 3)).toBe("marunouchi"); // Tokyo Station
    expect(tokyoZoneAt(-207, 99)).toBe("marunouchi"); // Meiji Seimei Kan
    expect(tokyoZoneAt(-533, 30)).toBe("kokyo"); // Fushimi Yagura
    expect(tokyoZoneAt(-78, 448)).toBe("ginza"); // Ginza Wako
    expect(tokyoZoneAt(30, 536)).toBe("ginza"); // Kabuki-za
    expect(tokyoZoneAt(0, -520)).toBe("kanda"); // Kanda
    expect(tokyoZoneAt(180, -40)).toBe("nihonbashi"); // Nihonbashi
    expect(tokyoZoneAt(420, -120)).toBe("ningyocho"); // Ningyocho
  });

  it("keeps buried cables in Marunouchi/Kokyo and overhead poles in backstreet districts", () => {
    expect(isBuriedCableZone(-100, 10)).toBe(true);
    expect(isBuriedCableZone(-400, 50)).toBe(true);
    expect(isBuriedCableZone(100, -550)).toBe(false); // Kanda backstreets
    expect(isBuriedCableZone(420, -100)).toBe(false); // Ningyocho
    expect(isBuriedCableZone(160, 420)).toBe(false); // Higashi-Ginza backstreets
  });

  it("identifies Yurakucho and Kanda railway viaduct corridors", () => {
    expect(isViaductCorridor(-190, 340)).toBe("yurakucho");
    expect(isViaductCorridor(-10, -450)).toBe("kanda");
    expect(isViaductCorridor(200, 400)).toBeNull();
  });

  it("classifies Tokyo buildings into the real architectural mix deterministically", () => {
    const counts = new Map<string, number>();
    let pitched = 0;
    for (const b of drawn) {
      const p = classifyTokyoBuilding(b);
      counts.set(p.kind, (counts.get(p.kind) ?? 0) + 1);
      if (p.pitchedKawara) pitched++;
      // Deterministic on repeated calls.
      expect(classifyTokyoBuilding(b)).toEqual(p);
    }
    expect(counts.get("office-tower") ?? 0).toBeGreaterThan(150);
    expect(counts.get("pencil-zakkyo") ?? 0).toBeGreaterThan(2000);
    expect(counts.get("wooden-house") ?? 0).toBeGreaterThan(500);
    expect(counts.get("manshon") ?? 0).toBeGreaterThan(1000);
    expect(pitched).toBeGreaterThan(500);
  });

  it("gives Marunouchi towers modern offices rather than wooden backstreet houses", () => {
    const marunouchiWooden = drawn.filter((b) => {
      const p = classifyTokyoBuilding(b);
      return p.zone === "marunouchi" && p.kind === "wooden-house";
    });
    expect(marunouchiWooden.length).toBe(0);
  });

  it("provides authentic Tokyo place finishes instead of Amsterdam brick", () => {
    const sample = drawn.find((b) => tokyoZoneAt(b.centre[0], b.centre[1]) === "ginza")!;
    const look = tokyoPlaceLook(sample, 7);
    expect(look.wall).toMatch(/^#[0-9a-f]{6}$/);
    expect(look.roof).toMatch(/^#[0-9a-f]{6}$/);
  });
});
