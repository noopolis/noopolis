// Shader pieces the screen passes share: HSV conversion, and cel shading's light bands and depth ink, which the full
// resolution cel pass (cel-post.ts) and the pixel look's cel variant (pixel-post.ts) both run, so the two agree.
import { drawnFar } from "../layout/index.ts";
import type { AxisView } from "./axis-camera.ts";

export const HSV_GLSL = `
vec3 rgbToHsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-5;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 hsvToRgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}
`;

// Its uniforms: uCelLens (x: 1 for a perspective camera, y: near, z: far), uCelRange (world units across the depth
// range of a parallel camera) and uCelTexel (world units per texel for a parallel camera, per texel and unit of
// distance for a perspective one), set by setCelLens.
export const CEL_GLSL = `
uniform vec3 uCelLens;
uniform float uCelRange;
uniform float uCelTexel;

// Four flat light bands over brightness v (the largest channel) with a soft step, and a highlight band near white.
// lift scales light up before banding, so dusk and night still use every band; keep holds that share of each
// surface's own tone inside its band, so materials stay apart while gradients of light flatten.
float celBand(float v, float lift, float keep) {
  float lit = clamp(v * lift, 0.0, 1.0);
  float x = lit * 4.0 - 0.5;
  float level = (floor(x) + smoothstep(0.4, 0.6, fract(x)) + 0.5) * 0.25;
  level = mix(level, 1.0, smoothstep(0.9, 0.95, lit));
  return clamp(level + (lit - level) * keep, 0.0, 1.0) / lift;
}

// Scales colour c to brightness to: hue and saturation stay the surface's own; near-black falls back to grey.
vec3 celTone(vec3 c, float to) {
  float v = max(c.r, max(c.g, c.b));
  return mix(vec3(to), c * (to / max(v, 1.0e-4)), smoothstep(0.0, 0.03, v));
}

// World units per unit of raw depth (x) and per texel (y) at raw depth d.
vec2 celScale(float d) {
  if (uCelLens.x < 0.5) return vec2(uCelRange, uCelTexel);
  float n = uCelLens.y, f = uCelLens.z;
  float z = 2.0 * n * f / ((f + n) - (2.0 * d - 1.0) * (f - n));
  return vec2(z * z * (f - n) / (n * f), z * uCelTexel);
}

// Ink from depth sampled r texels around uv. Raw depth is linear across the screen on any plane under both cameras,
// so the second difference along a line is zero on flat ground or a flat wall, whatever its angle: it measures how
// far the neighbours sit off this pixel's plane. Far behind it by more than the sample's own reach is a silhouette
// (inked on the near side only); smaller bends are creases, convex (ridges, roof edges) or concave (inside corners).
// Returns (silhouette, convex, concave), each 0..1, the same at every zoom for the same r.
vec3 celInk(highp sampler2D depth, vec2 uv, vec2 texel, float d, float r) {
  vec2 sc = celScale(d);
  float reach = r * sc.y;
  float jump = max(0.3, 2.5 * reach);
  vec3 ink = vec3(0.0);
  vec2 dirs[4] = vec2[4](vec2(1.0, 0.0), vec2(0.0, 1.0), vec2(0.7071, 0.7071), vec2(0.7071, -0.7071));
  for (int i = 0; i < 4; i++) {
    // Snap once before mirroring. At half-texel boundaries nearest filtering can pick
    // unequal distances on opposite sides, turning a constant slope into stripes.
    vec2 o = roundEven(dirs[i] * r) * texel;
    float a = texture(depth, uv - o).r;
    float b = texture(depth, uv + o).r;
    float off = (a + b - 2.0 * d) * sc.x;
    float bend = off / reach;
    float sil = smoothstep(jump, 2.0 * jump, off);
    float behind = smoothstep(jump, 2.0 * jump, -off);
    ink.x = max(ink.x, sil);
    ink.y = max(ink.y, smoothstep(0.35, 0.9, bend) * (1.0 - sil));
    ink.z = max(ink.z, smoothstep(0.35, 0.9, -bend) * (1.0 - behind));
  }
  return ink;
}
`;

/** How strong ink and rim light are at `scale` CSS pixels per world unit: thinner as the camera pulls back, so a
 * whole city seen from afar never turns dark with lines. The pixel look's own linework fades the same way. */
export function celInkWeight(scale: number): number {
  const t = Math.max(0, Math.min(1, (scale - 2.5) / 8.5));
  return 0.32 + 0.68 * t * t * (3 - 2 * t);
}

export interface CelLens {
  readonly lens: readonly [number, number, number];
  readonly range: number;
  readonly texel: number;
}

/** The camera numbers celScale needs for `view`, with `texelCss` CSS pixels per texel of the depth it reads. */
export function celLens(view: AxisView, reach: number, texelCss: number): CelLens {
  const eye = view.perspective;
  if (eye) return { lens: [1, eye.near, drawnFar(eye)], range: 0, texel: texelCss / eye.focal };
  return { lens: [0, 0, 0], range: 2 * Math.max(reach, 1), texel: texelCss / view.scale };
}

/** Sets the celScale uniforms of a material from `lens`. */
export function setCelLens(uniforms: Record<string, { value: unknown }>, lens: CelLens): void {
  uniforms["uCelLens"]!.value = lens.lens;
  uniforms["uCelRange"]!.value = lens.range;
  uniforms["uCelTexel"]!.value = lens.texel;
}

/** Fresh celScale uniforms for a material. */
export const celLensUniforms = (): Record<string, { value: unknown }> => ({
  uCelLens: { value: [0, 0, 0] }, uCelRange: { value: 1 }, uCelTexel: { value: 1 },
});
