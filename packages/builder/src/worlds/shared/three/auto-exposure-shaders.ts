// GLSL3 fragment shaders for pure-GPU auto exposure (eye adaptation) in the Detailed look:
//   64x36 center-weighted log-luminance meter -> 32x36 row histogram -> 32x1 histogram ->
//   1x1 top-5%-trimmed log-average & asymmetric temporal adaptation (zero CPU readback).
// Plain strings: no three.js import.

export const AUTO_EXPOSURE_MIN_LOG = -10.0;
export const AUTO_EXPOSURE_LOG_RANGE = 14.0;
export const AUTO_EXPOSURE_BINS = 32;
export const AUTO_EXPOSURE_STOPS_BIAS = 2.0;
export const AUTO_EXPOSURE_STOPS_SPAN = 4.0;
export const AUTO_EXPOSURE_LOCAL_W = 16;
export const AUTO_EXPOSURE_LOCAL_H = 9;

export const LUM_DOWNSAMPLE_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D tScene;
uniform highp sampler2D tDepth;
uniform vec2 uSrcTx;
in vec2 vUv;
out vec4 fragColor;

vec3 toLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }

void main() {
  vec4 c0 = texture(tScene, vUv + vec2(-0.5, -0.5) * uSrcTx);
  vec4 c1 = texture(tScene, vUv + vec2( 0.5, -0.5) * uSrcTx);
  vec4 c2 = texture(tScene, vUv + vec2(-0.5,  0.5) * uSrcTx);
  vec4 c3 = texture(tScene, vUv + vec2( 0.5,  0.5) * uSrcTx);
  vec4 avg = 0.25 * (c0 + c1 + c2 + c3);
  float d = texture(tDepth, vUv).r;
  float isSky = step(0.99998, d);
  float valid = step(0.01, avg.a) * (1.0 - isSky);
  vec3 lin = toLinear(avg.rgb);
  float lum = dot(lin, vec3(0.2126, 0.7152, 0.0722));
  float logL = clamp(log2(max(lum, 1e-4)), ${AUTO_EXPOSURE_MIN_LOG.toFixed(1)}, ${(AUTO_EXPOSURE_MIN_LOG + AUTO_EXPOSURE_LOG_RANGE).toFixed(1)});
  float normLog = (logL - (${AUTO_EXPOSURE_MIN_LOG.toFixed(1)})) / ${AUTO_EXPOSURE_LOG_RANGE.toFixed(1)};
  // Center-weighted metering biased slightly below midline so street walls and facades dominate over upper sky.
  vec2 p = (vUv - vec2(0.5, 0.45)) * vec2(1.55, 1.85);
  float weight = exp(-0.5 * dot(p, p)) * valid;
  float inTop = step(0.70, vUv.y) * step(0.01, avg.a);
  fragColor = vec4(normLog, weight, isSky * inTop, inTop);
}`;

export const HIST_ROW_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D tLum;
uniform int uWidth;
out vec4 fragColor;

void main() {
  int bin = int(gl_FragCoord.x);
  int row = int(gl_FragCoord.y);
  float wSum = 0.0;
  float uSum = 0.0;
  float topSky = 0.0;
  float topCnt = 0.0;
  for (int x = 0; x < 64; x++) {
    if (x >= uWidth) break;
    vec4 s = texelFetch(tLum, ivec2(x, row), 0);
    int b = clamp(int(floor(s.r * ${AUTO_EXPOSURE_BINS.toFixed(1)})), 0, ${AUTO_EXPOSURE_BINS - 1});
    if (b == bin) {
      wSum += s.g;
      uSum += s.g * s.r;
    }
    if (bin == 0) {
      topSky += s.b;
      topCnt += s.a;
    }
  }
  float invW = 1.0 / max(float(uWidth), 1.0);
  fragColor = vec4(wSum * invW, uSum * invW, topSky * invW, topCnt * invW);
}`;

export const HIST_REDUCE_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D tHistRow;
uniform int uHeight;
out vec4 fragColor;

void main() {
  int bin = int(gl_FragCoord.x);
  vec4 sum = vec4(0.0);
  for (int y = 0; y < 36; y++) {
    if (y >= uHeight) break;
    sum += texelFetch(tHistRow, ivec2(bin, y), 0);
  }
  fragColor = sum / max(float(uHeight), 1.0);
}`;

export const EXPOSURE_ADAPT_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D tHist;
uniform sampler2D tPrev;
// uParams: x = targetKey, y = minStops, z = maxStops, w = baseStrength
uniform vec4 uParams;
// uTiming: x = dtSec, y = tauBrighter, z = tauDarker, w = snap (>0.5 jumps immediately)
uniform vec4 uTiming;
// uRoof: x = roofBoostStrength (0 at >=40 m), y = deadzoneStops, z = resetPrevToZero (>0.5 treats prevStops as 0)
uniform vec3 uRoof;
out vec4 fragColor;

void main() {
  float totalW = 0.0;
  for (int b = 0; b < ${AUTO_EXPOSURE_BINS}; b++) {
    totalW += texelFetch(tHist, ivec2(b, 0), 0).r;
  }
  vec2 topInfo = texelFetch(tHist, ivec2(0, 0), 0).ba;
  float topSkyFrac = topInfo.y > 1e-5 ? (topInfo.x / topInfo.y) : 1.0;
  float roofed = 1.0 - smoothstep(0.05, 0.25, topSkyFrac);
  float strength = max(uParams.w, uRoof.x * roofed);

  // Exclude the brightest 5 percent (sky leaks, lamps, bright signs, sunlit glints) continuously across bins.
  // Also track the 90th percentile (brightest 10 percent) so sunlit patches restrain over-bright global lift.
  float cutoffW = totalW * 0.95;
  float p90W = totalW * 0.90;
  float p90U = 0.5;
  bool gotP90 = false;
  float accW = 0.0;
  float accWU = 0.0;
  for (int b = 0; b < ${AUTO_EXPOSURE_BINS}; b++) {
    vec2 h = texelFetch(tHist, ivec2(b, 0), 0).rg;
    if (accW >= cutoffW) break;
    float take = min(h.x, cutoffW - accW);
    if (!gotP90 && accW + take >= p90W) {
      float binFrac = h.x > 1e-7 ? clamp((p90W - accW) / h.x, 0.0, 1.0) : 0.5;
      p90U = (float(b) + binFrac) / ${AUTO_EXPOSURE_BINS.toFixed(1)};
      gotP90 = true;
    }
    float frac = h.x > 1e-7 ? (take / h.x) : 0.0;
    accW += take;
    accWU += h.y * frac;
  }

  float uAvg = accW > 1e-6 ? (accWU / accW) : 0.5;
  float avgLogL = ${AUTO_EXPOSURE_MIN_LOG.toFixed(1)} + uAvg * ${AUTO_EXPOSURE_LOG_RANGE.toFixed(1)};
  float avgLum = exp2(avgLogL);
  float p90Lum = exp2(${AUTO_EXPOSURE_MIN_LOG.toFixed(1)} + p90U * ${AUTO_EXPOSURE_LOG_RANGE.toFixed(1)});

  float rawStops = totalW > 1e-5 ? log2(uParams.x / max(avgLum, 1e-4)) : 0.0;
  float hiSafe = log2(0.72 / max(p90Lum, 1e-4));
  if (rawStops > 0.0 && hiSafe < rawStops) {
    rawStops = mix(rawStops, max(0.0, hiSafe), 0.38);
  }
  float dz = uRoof.y;
  if (abs(rawStops) <= dz) rawStops = 0.0;
  else rawStops -= sign(rawStops) * dz;

  float targetStops = clamp(rawStops, uParams.y, uParams.z) * strength;
  float prevStops = uRoof.z > 0.5
    ? 0.0
    : (texelFetch(tPrev, ivec2(0, 0), 0).r * ${AUTO_EXPOSURE_STOPS_SPAN.toFixed(1)} - ${AUTO_EXPOSURE_STOPS_BIAS.toFixed(1)});
  float tau = targetStops > prevStops ? uTiming.y : uTiming.z;
  float alpha = 1.0 - exp(-max(uTiming.x, 0.0) / max(tau, 1e-4));
  float adapted = uTiming.w > 0.5 ? targetStops : mix(prevStops, targetStops, alpha);

  float encAdapt = clamp((adapted + ${AUTO_EXPOSURE_STOPS_BIAS.toFixed(1)}) / ${AUTO_EXPOSURE_STOPS_SPAN.toFixed(1)}, 0.0, 1.0);
  float encTarget = clamp((targetStops + ${AUTO_EXPOSURE_STOPS_BIAS.toFixed(1)}) / ${AUTO_EXPOSURE_STOPS_SPAN.toFixed(1)}, 0.0, 1.0);
  fragColor = vec4(encAdapt, encTarget, uAvg, 1.0);
}`;

export const LOCAL_GRID_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D tLum;
uniform ivec2 uMeterSize;
in vec2 vUv;
out vec4 fragColor;

void main() {
  // Smooth 16x9 local luminance grid averaged over an overlapping 9x9 window in 64x36 tLum (sky excluded).
  vec2 center = vUv * vec2(uMeterSize) - 0.5;
  ivec2 base = ivec2(round(center));
  float sumLog = 0.0;
  float sumW = 0.0;
  for (int dy = -4; dy <= 4; dy++) {
    for (int dx = -4; dx <= 4; dx++) {
      ivec2 tc = clamp(base + ivec2(dx, dy), ivec2(0), uMeterSize - ivec2(1));
      vec4 s = texelFetch(tLum, tc, 0);
      float valid = step(1e-5, s.g);
      float d2 = float(dx * dx + dy * dy);
      float gw = exp(-d2 * 0.09) * valid;
      sumLog += s.r * gw;
      sumW += gw;
    }
  }
  float normLog = sumW > 1e-5 ? (sumLog / sumW) : 0.72;
  fragColor = vec4(normLog, sumW > 1e-5 ? 1.0 : 0.0, 0.0, 1.0);
}`;
