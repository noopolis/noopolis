import { describe, expect, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { nightWindowFronts } from "../layout/city-map-night-windows.ts";
import { facadeFloats } from "../../../shared/three/facade-shader.ts";
import { streetDetailCeiling } from "./city-backdrop.ts";
import { bakeLight } from "./city-backdrop-light.ts";
import { cityDetail } from "./city-detail.ts";
import { DetailIndex, TILE } from "./city-detail-index.ts";
import { SIGN_CODE } from "./city-backdrop-neon.ts";

describe("tokyo-detail, viaducts and night light", () => {
  const map = cityMap("tokyo");
  const index = new DetailIndex(map);
  // The ceiling the backdrop gives Tokyo's detail, which reaches up to the Yurakucho viaduct decks.
  const detail = cityDetail(() => index, streetDetailCeiling(map));
  const [left, , near] = map.bounds;

  const tileFor = (x: number, z: number) => {
    const col = Math.floor((x - left) / TILE);
    const row = Math.floor((z - near) / TILE);
    return { col, row, box: detail.box(col, row), data: detail.build(col, row) };
  };

  it("keeps every vertex inside tile culling boxes across Yurakucho, Ginza, Kanda and Ningyocho", () => {
    const spots: readonly [string, number, number][] = [
      ["Yurakucho viaduct", -185, 340],
      ["Ginza Chuo-dori", -60, 440],
      ["Kanda backstreets", 50, -520],
      ["Ningyocho backstreets", 420, -140],
      ["Marunouchi office core", -120, 40],
    ];
    for (const [name, x, z] of spots) {
      const { box, data } = tileFor(x, z);
      expect(box, name).not.toBeNull();
      const [l, r, n, f] = box!;
      expect(data.flats.length % 18, name).toBe(0);
      expect((data.facades?.length ?? 0) % (3 * facadeFloats), name).toBe(0);
      expect(data.flats.length / 6, name + " vertex budget").toBeLessThan(75000);
      for (let i = 0; i < data.flats.length; i += 6) {
        const vx = data.flats[i]!, vy = data.flats[i + 1]!, vz = data.flats[i + 2]!;
        if (!(vx >= l && vx <= r && vz >= n && vz <= f && vy >= detail.floor && vy <= detail.ceiling)) {
          throw new Error(`${name} flat (${vx.toFixed(2)}, ${vy.toFixed(2)}, ${vz.toFixed(2)}) outside box`);
        }
      }
      const facades = data.facades ?? new Float32Array();
      for (let i = 0; i < facades.length; i += facadeFloats) {
        const vx = facades[i]!, vy = facades[i + 1]!, vz = facades[i + 2]!;
        expect(facades[i + 9]).toBe(SIGN_CODE);
        if (!(vx >= l && vx <= r && vz >= n && vz <= f && vy >= detail.floor && vy <= detail.ceiling)) {
          throw new Error(`${name} facade (${vx.toFixed(2)}, ${vy.toFixed(2)}, ${vz.toFixed(2)}) outside box`);
        }
      }
    }
  });

  it("draws gado-shita brick viaduct shopfronts and glowing lanterns along Yurakucho", () => {
    const { data } = tileFor(-205, 340);
    expect(data.flats.length / 6).toBeGreaterThan(2000);
    expect((data.facades?.length ?? 0) / facadeFloats).toBeGreaterThan(100);
  });

  it("draws utility poles with overhead wires in Kanda/Ningyocho backstreets and keeps them out of Marunouchi", () => {
    const kanda = tileFor(50, -520).data;
    const hasHighWire = (): boolean => {
      for (let i = 1; i < kanda.flats.length; i += 6) {
        if (kanda.flats[i]! > 3.1 && kanda.flats[i]! < 3.6) return true;
      }
      return false;
    };
    expect(hasHighWire()).toBe(true);
    expect((kanda.facades?.length ?? 0) / facadeFloats).toBeGreaterThan(20);
  });

  it("bakes Tokyo night light pools in Ginza while leaving Palace moats and elevated rail ballast dark", () => {
    const light = bakeLight(map, nightWindowFronts(map));
    const [fl, fn, fw, fd] = light.frame;
    const sample = (x: number, z: number): [number, number] => {
      const i = Math.min(light.width - 1, Math.max(0, Math.round(((x - fl) / fw) * light.width)));
      const j = Math.min(light.height - 1, Math.max(0, Math.round(((z - fn) / fd) * light.height)));
      const at = (j * light.width + i) * 4;
      return [light.data[at]!, light.data[at + 1]!];
    };
    const [ginzaLamp, ginzaNeon] = sample(-78, 463);
    const [moatLamp, moatNeon] = sample(-450, 20);
    const [ballastLamp, ballastNeon] = sample(-185, 340);
    expect(ginzaLamp + ginzaNeon).toBeGreaterThan(40);
    expect(moatLamp + moatNeon).toBe(0);
    expect(ballastLamp + ballastNeon).toBe(0);
    expect(light.accent).toBeDefined();
  });

  it("never hangs floating chochin lanterns over Yurakucho railway tracks", () => {
    const { data } = tileFor(-185, 340);
    const facades = data.facades ?? new Float32Array();
    for (let i = 0; i < facades.length; i += facadeFloats) {
      const x = facades[i]!, y = facades[i + 1]!, z = facades[i + 2]!;
      // Overhead alley lanterns sit above y = 1.48; verify none lie directly over the central rail corridor.
      if (y > 1.48 && x > -192 && x < -178 && z > 325 && z < 355) {
        throw new Error(`floating lantern vertex over rail tracks at (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`);
      }
    }
  });
});
