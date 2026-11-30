import { lamplight } from "./scene-light.ts";
import type { Vec3 } from "./scene-camera.ts";

// One ambient palette lights the streets, interiors and sky in both painters.
// `center` and `edge` are the sky's CSS colours; the neutral light has none.
export interface CityLight { gain: Vec3; glow: number; center?: string; edge?: string }
export interface DaylightLevel { light?: number | undefined }
export interface CloudCover { cloud: number; sun: number }

const palettes = new Map<number, CityLight>();
export { lamplight };
export const neutralLight: CityLight = { gain: [1, 1, 1], glow: 0 };

export function cityLighting(daylight: DaylightLevel | null | undefined, weather?: CloudCover | null): CityLight {
  if (!daylight && !weather) return neutralLight;
  const light = Math.round((daylight?.light ?? 1) * 128);
  const cover = weather ? Math.round(16 * weather.cloud * (1 - .6 * weather.sun)) : 0;
  if (!daylight && !cover) return neutralLight;
  const key = light * 17 + cover;
  let palette = palettes.get(key);
  if (!palette) {
    const day = light / 128, dusk = 4 * day * (1 - day), shade = cover / 16;
    const gain: Vec3 = [.36 + .64 * day + .25 * dusk, .45 + .55 * day + .014 * dusk, .66 + .34 * day - .16 * dusk];
    const lift: Vec3 = [1, 5, 14], veil = (v: number, k: number): number => v * (1 - day * shade * k);
    const sky = (night: Vec3, noon: Vec3, amber: Vec3): string => "rgb(" + night.map((v, i) =>
      Math.round(v + day * ((noon[i] ?? 0) - v) + dusk * (amber[i] ?? 0) * (1 - .65 * shade) +
        day * shade * (lift[i] ?? 0))).join(",") + ")";
    palette = { gain: [veil(gain[0], .24), veil(gain[1], .16), veil(gain[2], .08)], glow: (1 - day) ** 1.4,
      center: sky([23, 36, 62], [65, 83, 80], [75, 23, 10]),
      edge: sky([9, 16, 34], [29, 43, 47], [36, 8, 9]) };
    palettes.set(key, palette);
  }
  return palette;
}
