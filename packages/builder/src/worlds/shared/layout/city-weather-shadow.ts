import { clamp, type WeatherScene } from "./city-weather-geometry.ts";

// Where the world has land under the sky, softened, over [x, z, width, depth]: clouds thin out past the map's edge.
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

export interface SkyShadow {
  begin(sunlight: number): void;
  // A puff at (x, y, z) of radius r and opacity alpha darkens its footprint on the ground below the sun.
  splat(x: number, y: number, z: number, r: number, alpha: number): void;
  // The strength the shadows draw at.
  end(): number;
}

// The part of a sky frame the shadows are written into (city-weather-sky.ts).
export interface ShadowGrid { shadow: Uint8Array; shadowSize: number; shadowFrame: Float32Array; shadowSlope: Float32Array; ground: number }

export function skyShadow(frame: ShadowGrid): SkyShadow {
  const { shadow, shadowSize: size, shadowFrame: rect, shadowSlope: slope } = frame;
  let strength = 0, any = false;
  return {
    begin(sunlight) {
      strength = .42 * clamp(sunlight);
      if (any) shadow.fill(0);
      any = false;
    },
    splat(x, y, z, r, alpha) {
      if (strength < .01 || alpha < .02) return;
      const sx = (rect[2] ?? 1) / size, sz = (rect[3] ?? 1) / size, lift = y - frame.ground;
      const gx = (x - (slope[0] ?? 0) * lift - (rect[0] ?? 0)) / sx - .5, gz = (z - (slope[1] ?? 0) * lift - (rect[1] ?? 0)) / sz - .5;
      const rx = r * .9 / sx, rz = r * .9 / sz;
      const i0 = Math.max(0, Math.ceil(gx - rx)), i1 = Math.min(size - 1, Math.floor(gx + rx));
      const j0 = Math.max(0, Math.ceil(gz - rz)), j1 = Math.min(size - 1, Math.floor(gz + rz));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const d = ((i - gx) / rx) ** 2 + ((j - gz) / rz) ** 2;
        if (d >= 1) continue;
        // Overlapping puffs darken together, as light passes each in turn.
        const k = j * size + i, cover = Math.min(1, 1.8 * alpha * (1 - d) * Math.sqrt(1 - d));
        shadow[k] = 255 - (255 - (shadow[k] ?? 0)) * (1 - cover);
        any = true;
      }
    },
    end: () => (any ? strength : 0),
  };
}
