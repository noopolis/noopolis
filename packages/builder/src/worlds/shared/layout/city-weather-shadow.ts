import { clamp, type WeatherScene } from "./city-weather-geometry.ts";

// Where the world has land under the sky, softened, over [x, z, width, depth]: clouds thin out past the map's edge.
// Cloud shadows themselves are cast on the GPU from the same cloud field (three/city-weather-passes.ts).
export interface LandMask { at(x: number, z: number): number }

export function landMask(scene: WeatherScene, [x0, z0, width, depth]: readonly number[], size = 32): LandMask {
  const cells = new Float32Array(size * size), blur = new Float32Array(size * size);
  const dx = (width ?? 1) / size, dz = (depth ?? 1) / size, left = x0 ?? 0, back = z0 ?? 0;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++)
    cells[j * size + i] = scene.land(left + (i + .5) * dx, back + (j + .5) * dz) ? 1 : 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      let sum = 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const ii = i + a, jj = j + b;
        sum += ii < 0 || jj < 0 || ii >= size || jj >= size ? 0 : cells[jj * size + ii] ?? 0;
      }
      blur[j * size + i] = sum / 9;
    }
    cells.set(blur);
  }
  return {
    at(x, z) {
      const u = clamp((x - left) / dx - .5, 0, size - 1), v = clamp((z - back) / dz - .5, 0, size - 1);
      const i = Math.min(size - 2, Math.floor(u)), j = Math.min(size - 2, Math.floor(v)), fu = u - i, fv = v - j;
      const a = cells[j * size + i] ?? 0, b = cells[j * size + i + 1] ?? 0;
      const c = cells[(j + 1) * size + i] ?? 0, d = cells[(j + 1) * size + i + 1] ?? 0;
      const m = clamp((((a + (b - a) * fu) * (1 - fv) + (c + (d - c) * fu) * fv) - .4) / .5);
      return m * m * (3 - 2 * m);
    },
  };
}
