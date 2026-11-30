// @ts-nocheck
import { cloudBanks } from "./city-weather-clouds.ts";
import { wetGround } from "./city-weather-ground.ts";
import { rainField } from "./city-weather-rain.ts";
import { clamp, seeded } from "./city-weather-geometry.ts";

// All positions and colors are in world space. A stream reuses its storage:
// the first count vertices are active; revision changes when it is rewritten.
export function createCityWeather({ bounds, ground = 0, height = ground, roofAt, groundAt, inside, seed = "" }) {
  const [left, right, back, front] = bounds;
  const width = Math.max(.1, right - left), depth = Math.max(.1, front - back);
  const span = Math.min(width, depth);
  const floor = groundAt ? (x, z) => groundAt(x, z) ?? ground : () => ground;
  const scene = {
    bounds, width, depth, span,
    ceiling: Math.max(ground, height) + clamp(span * .075, .65, 10),
    inside: inside || ((x, z) => x >= left && x <= right && z >= back && z <= front),
    groundAt: floor, surfaceAt: roofAt ? (x, z) => roofAt(x, z) ?? floor(x, z) : floor,
  };
  // Fair, dry weather needs no scene geometry, including on first launch.
  let clouds, rain, groundFilm, previous, result;
  return frame => {
    const w = frame?.weather;
    if (!w || (w.cloud <= .11 && w.rain < .015 && w.wet < .02 && w.wind <= .38)) { previous = null; return null; }
    const t = frame.renderTick ?? frame.tick ?? 0, light = clamp(frame.daylight?.light ?? 1);
    const angle = w.direction * Math.PI / 180;
    if (previous && t === previous.t && light === previous.light && w.cloud === previous.cloud &&
      w.rain === previous.rain && w.sun === previous.sun && w.wet === previous.wet &&
      w.wind === previous.wind && w.direction === previous.direction) return result;
    const wx = Math.sin(angle), wz = -Math.cos(angle);
    if (w.cloud > .11) clouds ??= cloudBanks(scene, seeded(seed + "/cloud"));
    if (w.rain >= .015) rain ??= rainField(scene, seeded(seed + "/rain"));
    const masses = w.cloud > .11 && clouds ? clouds.draw(t, w, light, wx, wz) : undefined;
    const drops = w.rain >= .015 && rain ? rain(t, w.rain, w.wind, wx, wz, light) : undefined;
    let ground;
    if (masses || w.wet >= .02 || w.wind > .38) {
      groundFilm ??= wetGround(scene, seeded(seed + "/ground"));
      ground = groundFilm(t, w, light, wx, wz, masses ? clouds.banks : []);
    }
    result = masses || drops || ground ? { clouds: masses, rain: drops, ground } : null;
    previous = { t, light, cloud: w.cloud, rain: w.rain, sun: w.sun, wet: w.wet, wind: w.wind, direction: w.direction };
    return result;
  };
}
