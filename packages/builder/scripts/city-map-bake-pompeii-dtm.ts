import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CITY_UNIT, type CityProjection } from "@noopolis/model";
import { encodeTerrain } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { forumMetres } from "../src/worlds/engines/street/layout/pompeii-forum-frame.ts";

export function pompeiiTerrain(demDir: string, proj: CityProjection, bounds: readonly [number, number, number, number]) {
  const [left, right, near, far] = bounds;
  const cols = Math.ceil((right - left) * CITY_UNIT / 10) + 1;
  const rows = Math.ceil((far - near) * CITY_UNIT / 10) + 1;
  const distance: number[] = [];
  const points = Array.from({ length: rows * cols }, (_, i) => {
    const x = left + (i % cols) * (right - left) / (cols - 1);
    const z = near + Math.floor(i / cols) * (far - near) / (rows - 1);
    const [u, v] = forumMetres(x, z);
    // The north approach climbs toward Via della Fortuna. Avoid concentrating the rise
    // under the baths in one steep pitch. The other three sides are much closer to grade.
    const across = Math.max(0, Math.abs(u + 3) - 39) / 75;
    const along = Math.max(0, Math.abs(v - 5) - 97) / (v < 0 ? 94 : 40);
    distance.push(Math.hypot(across, along));
    return proj.unproject(x, z);
  });
  const reader = fileURLToPath(new URL("./pompeii-dtm.py", import.meta.url));
  const raw = execFileSync(process.env["PYTHON"] ?? "python3", [reader, demDir + "/w45095_s10.tif"],
    { input: JSON.stringify(points), encoding: "utf8" });
  const samples = JSON.parse(raw) as number[];
  // A paved terrace, with a collar for the 10 m interpolation cells. Keep the local median datum.
  const court = samples.filter((_, i) => distance[i] === 0).sort((a, b) => a - b);
  const level = court[Math.floor(court.length / 2)]!;
  return encodeTerrain(cols, rows, samples.map((h, i) => {
    const t = Math.min(1, distance[i]!);
    return 10 * (level + (h - level) * t * t * (3 - 2 * t));
  }));
}
