// The Detailed look puts its film tone (detailed-post-shaders.ts) on every pixel of the scene. The Doral models, sky and air
// picture carry finished colours, so they hand over the value that this tone turns into the wanted colour.

import { Color, SRGBColorSpace } from "three";

/** Night share (0 day, 1 night) that the film tone uses; the entrance and the air layer keep it up to date. */
export const doralNight = { value: 0 };

/** The colour of the sky at the horizon (linear), as the sky dome in doral-entrance-lighting.ts paints it: far ground fades into it. */
export const doralHorizon = { value: new Color(0.75, 0.84, 0.93) };
const ROSE = [0.957, 0.812, 0.729], RAIN = [0.46, 0.50, 0.56], DAY = [0.806, 0.850, 0.890], DUSK = [0.43, 0.23, 0.205], NIGHT = [0.125, 0.115, 0.135];

export function syncDoralHorizon(night: number, evening: number, rain: number): void {
  const n = Math.max(0, Math.min(1, (night - 0.4) / 0.6)), late = n * n * (3 - 2 * n), toNight = night * (1 - evening * 0.88);
  const at = (k: 0 | 1 | 2): number => {
    const day = DAY[k]! + (ROSE[k]! - DAY[k]!) * evening, wet = day + (RAIN[k]! - day) * Math.min(0.9, rain * 0.88);
    return wet + (DUSK[k]! + (NIGHT[k]! - DUSK[k]!) * late - wet) * toNight;
  };
  doralHorizon.value.setRGB(at(0), at(1), at(2), SRGBColorSpace);
}

export const DORAL_FILM_GLSL = `
uniform float uDoralNight;
vec3 doralLinearToSrgb(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(hi, lo, step(c, vec3(0.0031308)));
}
vec3 doralAces(vec3 v) {
  v = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * v;
  v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * v, 0.0, 1.0);
}
/** wanted: display value (sRGB); returns what the film tone takes. */
vec3 doralFilmInput(vec3 wanted) {
  vec3 aim = max(mix(vec3(dot(wanted, vec3(0.299, 0.587, 0.114))), wanted, 1.0 / 1.05), vec3(0.0));
  aim = mix(aim / 12.92, pow((aim + 0.055) / 1.055, vec3(2.4)), step(0.04045, aim)) + 0.0004;
  vec3 e = aim * (1.3 + 11.0 * smoothstep(vec3(0.70), vec3(0.97), aim)); // near white the search starts high, or it ends grey
  for (int i = 0; i < 4; i++) {
    float weight = mix(0.78, 0.18, (1.0 - uDoralNight) * (1.0 - smoothstep(0.008, 0.065, dot(e, vec3(0.2126, 0.7152, 0.0722)))));
    e = clamp(e * aim / max(mix(e / (e + 0.85), doralAces(e), weight), vec3(0.0004)), 0.0, 30.0);
  }
  return pow(e * 0.6 / (0.96 + 0.10 * uDoralNight), vec3(1.0 / 2.2));
}
`;

/** Evening sky, measured band by band in the photo: orange at the ground, peach, rose, lilac, then blue overhead. Needs the sky's own noise. */
export const EVENING_SKY_GLSL = `
vec3 eveningSky(vec3 dir, float elev, float wisp) {
  vec3 eveSky = mix(vec3(0.957, 0.812, 0.729), vec3(0.961, 0.867, 0.800), smoothstep(0.0, 0.05, elev));
  eveSky = mix(eveSky, vec3(0.929, 0.863, 0.831), smoothstep(0.04, 0.09, elev));
  eveSky = mix(eveSky, vec3(0.847, 0.808, 0.820), smoothstep(0.08, 0.20, elev));
  eveSky = mix(eveSky, vec3(0.660, 0.715, 0.830), smoothstep(0.18, 0.48, elev));
  eveSky = mix(eveSky, vec3(0.470, 0.590, 0.790), smoothstep(0.45, 1.0, elev));
  // Soft clouds lit from below, and thin grey-violet bars low over the trees.
  float soft = smoothstep(0.40, 0.74, wisp) * smoothstep(0.05, 0.22, elev) * (1.0 - smoothstep(0.62, 0.95, elev));
  eveSky = mix(eveSky, mix(vec3(0.780, 0.725, 0.775), vec3(0.965, 0.800, 0.745), smoothstep(0.46, 0.70, wisp)), soft * 0.72);
  float bar = smoothstep(0.52, 0.74, sFbm(vec2(dir.x * 3.1 + dir.z * 4.3, elev * 46.0))) * smoothstep(0.012, 0.035, elev) * (1.0 - smoothstep(0.07, 0.13, elev));
  eveSky = mix(eveSky, vec3(0.800, 0.715, 0.735), bar * 0.55);
  return eveSky;
}
`;
