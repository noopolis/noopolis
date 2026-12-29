import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "vitest";
import type { PhotoFacadesManifest } from "../src/worlds/shared/three/index.ts";
import { evenFootM, STREET_FROM } from "./city-facades-foot.ts";

const PX = 50, W = 6 * PX, H = 8 * PX;

/** A brick house with two doors on a street that takes the lowest `streetM` metres of its picture. */
function picture(streetM: number): Uint8Array {
  const rgba = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const up = (H - 1 - y) / PX - streetM, at = x / PX, door = (at > 1 && at < 2) || (at > 4 && at < 5);
    const color = up < 0 ? (up > -0.1 ? [90, 90, 88] : [130, 126, 120]) : door && up < 2.4 ? [20, 40, 35] : [140, 90, 70];
    rgba.set([...color, 255], (y * W + x) * 4);
  }
  return rgba;
}

describe("city-facades-foot", () => {
  it("finds the street below a house and passes a house that stands on its foot", () => {
    for (const street of [0.6, 1.4]) assert.ok(Math.abs(evenFootM(picture(street), W, H, PX) - street) < 0.15, `${street} m of street`);
    assert.ok(evenFootM(picture(0), W, H, PX) < STREET_FROM);
  });

  it("finds no street on the walls of the restored fronts of Amsterdam", (context) => {
    try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); } catch { return context.skip(); }
    const folder = path.resolve(import.meta.dirname, "../../registry/cities/amsterdam/facades");
    const { atlases, edges } = JSON.parse(readFileSync(path.join(folder, "manifest.json"), "utf8")) as PhotoFacadesManifest;
    // Looked at one by one: plain plinths and a blank wall down to the pavement, with doors of the same colour or none.
    const plain = new Set([8010, 8501, 10743, 7538, 7624, 7727, 9216, 10217, 10476, 10486, 10719, 11879, 7940, 12060]), found: string[] = [];
    for (const { id, file, width, height } of atlases) {
      const rgba = execFileSync("ffmpeg", ["-v", "error", "-i", path.join(folder, file), "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 1 << 26 });
      for (const b of new Set(edges.filter((e) => e.z === id).map((e) => e.b))) {
        const own = edges.filter((e) => e.b === b), [{ uv, h, splitH }] = own as [PhotoFacadesManifest["edges"][number]], [low, part] = splitH ?? [h, 1];
        const even = evenFootM(rgba, width, Math.round((1 - uv[1]) * height), (uv[3] - uv[1]) * height * part / low,
          Math.min(...own.map((e) => e.uv[0])) * width, Math.max(...own.map((e) => e.uv[2])) * width);
        if (even >= STREET_FROM && !plain.has(b)) found.push(`${b}: ${even.toFixed(2)} m`);
      }
    }
    assert.deepEqual(found, []);
  });
});
