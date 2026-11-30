// @ts-nocheck
import { lamplight } from "./scene-light.ts";

// One ambient palette lights the streets, interiors and sky in both painters.
const palettes = new Map();
export { lamplight };
export const neutralLight = { gain: [1, 1, 1], glow: 0 };

export function cityLighting(daylight, weather) {
  if (!daylight && !weather) return neutralLight;
  const light = Math.round((daylight?.light ?? 1) * 128);
  const cover = weather ? Math.round(16 * weather.cloud * (1 - .6 * weather.sun)) : 0;
  if (!daylight && !cover) return neutralLight;
  const key = light * 17 + cover;
  if (!palettes.has(key)) {
    const day = light / 128, dusk = 4 * day * (1 - day), shade = cover / 16;
    const gain = [.36 + .64 * day + .25 * dusk, .45 + .55 * day + .014 * dusk, .66 + .34 * day - .16 * dusk];
    const sky = (night, noon, amber) => "rgb(" + night.map((v, i) =>
      Math.round(v + day * (noon[i] - v) + dusk * amber[i] * (1 - .65 * shade) +
        day * shade * ([1, 5, 14][i]))).join(",") + ")";
    palettes.set(key, { gain: gain.map((v,i) => v * (1 - day * shade * [.24, .16, .08][i])), glow: (1 - day) ** 1.4,
      center: sky([23, 36, 62], [65, 83, 80], [75, 23, 10]),
      edge: sky([9, 16, 34], [29, 43, 47], [36, 8, 9]) });
  }
  return palettes.get(key);
}
