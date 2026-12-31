// GLSL3 shaders for the detailed look's post-process pipeline: half-res orthographic SSAO, depth-aware
// bilateral blur, Karis-weighted bloom pyramid, and ACES filmic tone curve with subtle vignette and FXAA.
// Plain strings: no three.js import.
import { EVENING_SHADE } from "../layout/index.ts";

const glsl = (n: number): string => n.toFixed(3);

export const POST_VERTEX_SHADER = `precision highp float;
in vec3 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** Lays a finished picture on a larger canvas. */
export const SPREAD_FRAGMENT_SHADER = `precision highp float;
in vec2 vUv;
uniform sampler2D tSrc;
out vec4 fragColor;
void main() { fragColor = texture(tSrc, vUv); }`;

export const AO_FRAGMENT_SHADER = `precision highp float;
uniform highp sampler2D tDepth;
uniform vec2 uViewSpan;
uniform vec2 uRes;
uniform float uReach;
uniform float uRadWorld;
uniform vec4 uEye; // half the picture per unit of distance (x, y), then how depth follows distance; 0 for a parallel view
uniform float uEvening;
uniform highp sampler2D sunShadowMap;
uniform highp vec4 sunShadowParams;
uniform highp mat4 uToSun; // picture to shadow map
uniform vec4 uSun; // toward the sun as the eye has it, then the strength of its shadows
in vec2 vUv;
out vec4 fragColor;
bool fromEye = false;
vec2 here; // the point this fragment stands for
vec3 facing = vec3(0.0, 0.0, 1.0);
// The middle of the depth pixel under uv. This pass has half the pixels, so its own points lie between two of them.
vec2 centre(vec2 uv) { vec2 n = vec2(textureSize(tDepth, 0)); return (floor(uv * n + 0.25) + 0.5) / n; }
float along(float d) { return uEye.w / (d * 2.0 - 1.0 - uEye.z); }
vec3 vpos(vec2 uv, float d) {
  if (fromEye) { float w = along(d); return vec3((uv - 0.5) * 2.0 * uEye.xy * w, -w); }
  return vec3((uv.x - 0.5) * uViewSpan.x, (uv.y - 0.5) * uViewSpan.y, -(d * 2.0 - 1.0) * uReach);
}
float h21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float openness(float d) {
  vec3 P = vpos(here, d);
  vec2 tx = 1.0 / vec2(textureSize(tDepth, 0));
  vec3 px1 = vpos(here + vec2(tx.x, 0.0), texture(tDepth, here + vec2(tx.x, 0.0)).r) - P;
  vec3 px0 = P - vpos(here - vec2(tx.x, 0.0), texture(tDepth, here - vec2(tx.x, 0.0)).r);
  vec3 py1 = vpos(here + vec2(0.0, tx.y), texture(tDepth, here + vec2(0.0, tx.y)).r) - P;
  vec3 py0 = P - vpos(here - vec2(0.0, tx.y), texture(tDepth, here - vec2(0.0, tx.y)).r);
  vec3 N = normalize(cross(abs(px1.z) < abs(px0.z) ? px1 : px0, abs(py1.z) < abs(py0.z) ? py1 : py0));
  facing = N;
  float R = fromEye ? ${glsl(EVENING_SHADE.reach)} : uRadWorld;
  float rpx = fromEye ? clamp(R * uRes.x / max(-2.0 * uEye.x * P.z, 0.001), 2.0, uRes.y * 0.14) : clamp(R * (uRes.x / max(uViewSpan.x, 0.001)), 2.5, uRes.y * 0.08);
  float a0 = h21(gl_FragCoord.xy) * 6.2831853;
  float occ = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = a0 + float(i) * 2.3999632;
    float rr = sqrt((float(i) + 0.5) / 8.0) * rpx + 1.0;
    vec2 q = clamp(here + vec2(cos(a), sin(a)) * rr / uRes, vec2(0.001), vec2(0.999));
    if (fromEye) q = centre(q);
    float dq = texture(tDepth, q).r;
    if (dq >= 0.99999) continue;
    vec3 v = vpos(q, dq) - P;
    float vv = dot(v, v);
    float nd = dot(v, N) / sqrt(vv + 1e-4);
    occ += max(nd - 0.14, 0.0) * max(1.0 - vv / (R * R * 1.8), 0.0);
  }
  return 1.0 - clamp(occ / 8.0 * 2.1, 0.0, 0.72);
}
// How far the sun itself lights this point, 0..1.
float sunlit(float d) {
  float ndl = dot(facing, uSun.xyz);
  if (ndl <= 0.0 || uSun.w <= 0.0) return 0.0;
  highp vec4 s = uToSun * vec4(vec3(here, d) * 2.0 - 1.0, 1.0);
  highp vec3 sc = s.xyz / s.w * 0.5 + 0.5;
  bool mapped = sunShadowParams.x > 0.5 && all(greaterThan(sc, vec3(0.002))) && all(lessThan(sc, vec3(0.998)));
  float seen = mapped && sc.z - sunShadowParams.w * (1.0 + 2.0 * (1.0 - ndl)) > texture(sunShadowMap, sc.xy).r ? 0.0 : 1.0;
  return smoothstep(0.02, 0.15, ndl) * seen * uSun.w;
}
void main() {
  here = vUv;
  float d = texture(tDepth, here).r;
  if (d >= 0.99999) { fragColor = vec4(1.0, 1.0, 0.0, 1.0); return; }
  // An eye in the street sees depth shrink with distance. Read as a parallel view, it finds no contact at all.
  float evening = uEye.w == 0.0 ? 0.0 : uEvening;
  float ao = evening < 1.0 ? openness(d) : 1.0;
  if (evening > 0.0) { fromEye = true; here = centre(vUv); d = texture(tDepth, here).r; ao = mix(ao, openness(d), evening); }
  float lit = uEvening > 0.0 ? sunlit(d) : 0.0;
  if (fromEye) d = along(d) * uEye.y * 0.01;
  fragColor = vec4(ao, d, lit, 1.0);
}`;

export const AO_BLUR_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D tSrc;
uniform vec2 uDir;
uniform float uDepthTol;
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec3 c = texture(tSrc, vUv).rgb;
  float sum = c.r, lit = c.b, w = 1.0;
  for (int i = -2; i <= 2; i++) {
    if (i == 0) continue;
    vec3 s = texture(tSrc, vUv + uDir * float(i)).rgb;
    float k = exp(-float(i * i) * 0.25) * max(0.0, 1.0 - abs(s.g - c.g) / max(uDepthTol, 1e-5));
    sum += s.r * k;
    lit += s.b * k;
    w += k;
  }
  fragColor = vec4(sum / w, c.g, lit / w, 1.0);
}`;

export const BRIGHT_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D tSrc;
uniform vec2 uTx;
uniform float uLo;
uniform float uHi;
in vec2 vUv;
out vec4 fragColor;
vec3 sampleBright(vec2 o) {
  vec4 raw = texture(tSrc, vUv + o * uTx);
  vec3 c = min(max(raw.rgb, vec3(0.0)), vec3(6.0)) * min(raw.a, 1.0);
  float l = max(c.r, max(c.g, c.b));
  return c * smoothstep(uLo, uHi, l);
}
void main() {
  vec3 a = sampleBright(vec2(-1.0, -1.0));
  vec3 b = sampleBright(vec2(1.0, -1.0));
  vec3 c = sampleBright(vec2(-1.0, 1.0));
  vec3 d = sampleBright(vec2(1.0, 1.0));
  float wa = 1.0 / (1.0 + max(a.r, max(a.g, a.b)));
  float wb = 1.0 / (1.0 + max(b.r, max(b.g, b.b)));
  float wc = 1.0 / (1.0 + max(c.r, max(c.g, c.b)));
  float wd = 1.0 / (1.0 + max(d.r, max(d.g, d.b)));
  fragColor = vec4((a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd), 1.0);
}`;

export const DOWN_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D tSrc;
uniform vec2 uTx;
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec3 c = texture(tSrc, vUv).rgb * 4.0
    + texture(tSrc, vUv + vec2(-1.0, -1.0) * uTx).rgb
    + texture(tSrc, vUv + vec2(1.0, -1.0) * uTx).rgb
    + texture(tSrc, vUv + vec2(-1.0, 1.0) * uTx).rgb
    + texture(tSrc, vUv + vec2(1.0, 1.0) * uTx).rgb;
  fragColor = vec4(c * 0.125, 1.0);
}`;

export const UP_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D tSrc;
uniform vec2 uTx;
uniform float uK;
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec3 c = vec3(0.0);
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float w = (2.0 - abs(float(x))) * (2.0 - abs(float(y)));
      c += texture(tSrc, vUv + vec2(float(x), float(y)) * uTx).rgb * w;
    }
  }
  fragColor = vec4(c * (uK / 16.0), 1.0);
}`;

export const TONE_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D tScene;
uniform sampler2D tAO;
uniform sampler2D tBloom;
uniform sampler2D tAdapt;
uniform sampler2D tLocal;
uniform highp sampler2D tDepth;
uniform vec2 uSrcTx;
uniform float uAO;
uniform float uBloom;
uniform float uExposure;
uniform float uAutoExposure;
uniform float uVig;
uniform float uDay;
uniform float uEvening;
uniform float uMarked; // 1 where the contact pass has told sun from shade, 0 in far views, which skip it
in vec2 vUv;
out vec4 fragColor;

const mat3 ACES_IN = mat3(
  0.59719, 0.07600, 0.02840,
  0.35458, 0.90834, 0.13383,
  0.04823, 0.01566, 0.83777
);
const mat3 ACES_OUT = mat3(
  1.60475, -0.10208, -0.00327,
  -0.53108, 1.10813, -0.07276,
  -0.07367, -0.00605, 1.07602
);
vec3 acesFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 toLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

vec3 sampleFXAA(vec2 uv, out float alpha) {
  vec4 m = texture(tScene, uv);
  alpha = m.a;
  if (alpha < 0.01) return m.rgb;
  vec3 nw = texture(tScene, uv + vec2(-1.0, -1.0) * uSrcTx * 0.75).rgb;
  vec3 ne = texture(tScene, uv + vec2(1.0, -1.0) * uSrcTx * 0.75).rgb;
  vec3 sw = texture(tScene, uv + vec2(-1.0, 1.0) * uSrcTx * 0.75).rgb;
  vec3 se = texture(tScene, uv + vec2(1.0, 1.0) * uSrcTx * 0.75).rgb;
  const vec3 lumW = vec3(0.299, 0.587, 0.114);
  float lM = dot(m.rgb, lumW);
  float lNW = dot(nw, lumW), lNE = dot(ne, lumW), lSW = dot(sw, lumW), lSE = dot(se, lumW);
  float mn = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float mx = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (mx - mn < max(0.05, mx * 0.14)) return m.rgb;
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + max((lNW + lNE + lSW + lSE) * 0.03, 1.0 / 128.0));
  dir = clamp(dir * rcp, -4.0, 4.0) * uSrcTx;
  vec3 a = 0.5 * (texture(tScene, uv + dir * (-1.0 / 6.0)).rgb + texture(tScene, uv + dir * (1.0 / 6.0)).rgb);
  vec3 b = a * 0.5 + 0.25 * (texture(tScene, uv - dir * 0.5).rgb + texture(tScene, uv + dir * 0.5).rgb);
  float lb = dot(b, lumW);
  return (lb < mn || lb > mx) ? a : b;
}

void main() {
  float alpha = 0.0;
  vec3 raw = sampleFXAA(vUv, alpha);
  // Library people write more than 1 (library/shader.ts): in open shade their dark hair, shoes and cloth keep their tones.
  float person = clamp(alpha - 1.0, 0.0, 1.0);
  alpha = min(alpha, 1.0);
  vec3 bloom = texture(tBloom, vUv).rgb * uBloom;
  float adaptedStops = uAutoExposure > 0.5 ? (texelFetch(tAdapt, ivec2(0, 0), 0).r * 4.0 - 2.0) : 0.0;
  float adaptGain = exp2(adaptedStops);
  // Keep bloom restrained when auto exposure lifts dark night or indoor scenes so lamps and signs never burn out.
  float bloomGain = mix(min(adaptGain, 1.0), min(adaptGain, 1.25), uDay * 0.4);
  if (alpha < 0.005) {
    float glow = max(bloom.r, max(bloom.g, bloom.b));
    if (glow < 0.002) { fragColor = vec4(0.0); return; }
    vec3 bTone = toSRGB(clamp(ACES_OUT * acesFit(ACES_IN * (toLinear(bloom) * (uExposure * bloomGain / 0.6))), 0.0, 1.0));
    fragColor = vec4(bTone, clamp(glow * 1.4, 0.0, 1.0));
    return;
  }
  vec3 lin = toLinear(raw);
  float inSun = uEvening > 0.0 ? texture(tAO, vUv).b * uMarked : 0.0;
  if (uAO > 0.01) {
    float ao = texture(tAO, vUv).r;
    if (uEvening > 0.0) ao = mix(ao, 1.0, inSun * uEvening);
    float lum = dot(raw, vec3(0.299, 0.587, 0.114));
    float shadowGuard = 0.35 + 0.65 * smoothstep(0.06, 0.26, lum);
    lin *= mix(1.0, ao, uAO * shadowGuard * (1.0 - smoothstep(0.85, 1.8, lum) * 0.85));
    // In evening shade nothing else grounds feet and wall foots.
    if (uEvening > 0.0) lin *= mix(1.0, ao, uEvening * ${glsl(EVENING_SHADE.contact)} * shadowGuard * (1.0 - smoothstep(0.42, 0.60, lum)));
  }
  vec3 baseExposed = lin * (uExposure / 0.6);
  float baseLum = dot(baseExposed, vec3(0.2126, 0.7152, 0.0722));
  float isSky = step(0.99998, texture(tDepth, vUv).r);
  // Anchor deep blacks (< 16 sRGB) so eye adaptation lifts shaded mid-tones without milky blacks.
  float blackAnchor = smoothstep(0.0018, 0.011, baseLum);
  float localStops = adaptedStops;
  if (uAutoExposure > 0.5 && adaptedStops > 0.0) {
    // Local exposure from the 16x9 luminance grid: open shaded mid-tones while keeping sunlit ground <= 235 and blacks deep.
    float localLum = exp2(-10.0 + texture(tLocal, vUv).r * 14.0);
    float brightCue = max(baseLum, localLum * 0.80);
    float sunProtect = smoothstep(0.04, 0.52, brightCue);
    localStops = adaptedStops * mix((1.0 - sunProtect) * max(blackAnchor, person), 0.45, isSky);
  }
  float inShade = 0.0;
  if (uEvening > 0.0 && adaptedStops > 0.0) {
    // Evening shade: one even slope from joints to pale walls, so stones keep their contrast. Sunlit surfaces stay as they are.
    float even = adaptedStops * mix(1.0, ${glsl(EVENING_SHADE.rest)}, smoothstep(${glsl(EVENING_SHADE.dark)}, ${glsl(EVENING_SHADE.pale)}, log2(max(baseLum, 1e-5))));
    float byLight = smoothstep(${glsl(EVENING_SHADE.sunlit[0])}, ${glsl(EVENING_SHADE.sunlit[1])}, baseLum), glowing = smoothstep(0.6, 1.2, baseLum);
    float sunlit = max(isSky, mix(byLight, max(inSun, glowing), uMarked));
    inShade = uEvening * (1.0 - sunlit);
    localStops = mix(localStops, even, inShade);
  }
  float localGain = exp2(localStops);
  float shadeAdapt = clamp(localStops / 1.4, 0.0, 1.0) * uDay * (1.0 - isSky);
  // Deep-shade mid-tone lift (0 on true blacks, sunlit ground, mid-tones, aerial, night).
  float shadowLift = 1.0 + 1.25 * shadeAdapt * blackAnchor * (1.0 - person) * (1.0 - smoothstep(0.008, 0.052, baseLum));
  if (inShade > 0.0) {
    float lift = ${glsl(EVENING_SHADE.lift)} * shadeAdapt * (1.0 - person) * (1.0 - smoothstep(${glsl(EVENING_SHADE.black)}, ${glsl(EVENING_SHADE.dim)}, log2(max(baseLum, 1e-5))));
    shadowLift = mix(shadowLift, exp2(lift), inShade);
  }
  vec3 exposed = baseExposed * (localGain * shadowLift) + toLinear(bloom) * (uExposure * bloomGain / 0.6);
  vec3 aces = clamp(ACES_OUT * acesFit(ACES_IN * exposed), 0.0, 1.0);
  // Soft toe preserve keeps dark brick readable in deep daytime shade while anchoring true blacks to ACES.
  vec3 softToe = exposed / (exposed + vec3(0.85));
  float toeEnd = mix(0.065, 0.14, shadeAdapt);
  float toeAnchor = mix(blackAnchor, smoothstep(0.0, 0.05, baseLum), shadeAdapt * person);
  float acesWeight = mix(0.78, 0.24, uDay * toeAnchor * (1.0 - smoothstep(0.008, toeEnd, baseLum)));
  vec3 mapped = mix(softToe, aces, acesWeight);
  vec2 q = vUv - 0.5;
  mapped *= 1.0 - uVig * smoothstep(0.32, 0.90, length(q * vec2(1.0, 0.82)));
  vec3 srgb = toSRGB(mapped);
  float l = dot(srgb, vec3(0.299, 0.587, 0.114));
  srgb = clamp(mix(vec3(l), srgb, 1.05), 0.0, 1.0);
  fragColor = vec4(srgb, alpha);
}`;
