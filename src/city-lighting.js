// The same palette lights mesh faces, headlights and the sky in both painters.
const palettes = new Map();
export const neutralLight = { gain: [1, 1, 1], glow: 0 };
export const lamplight = [1, .79, .48];

export function cityLighting(daylight) {
  if (!daylight) return neutralLight;
  const key = Math.round(daylight.light * 128);
  if (!palettes.has(key)) {
    const day = key / 128, dusk = 4 * day * (1 - day);
    const gain = [.36 + .64 * day + .25 * dusk, .45 + .55 * day + .014 * dusk, .66 + .34 * day - .16 * dusk];
    const sky = (night, noon, amber) => "rgb(" + night.map((v, i) =>
      Math.round(v + day * (noon[i] - v) + dusk * amber[i])).join(",") + ")";
    palettes.set(key, { gain, glow: (1 - day) ** 1.4,
      center: sky([23, 36, 62], [65, 83, 80], [75, 23, 10]),
      edge: sky([9, 16, 34], [29, 43, 47], [36, 8, 9]) });
  }
  return palettes.get(key);
}
