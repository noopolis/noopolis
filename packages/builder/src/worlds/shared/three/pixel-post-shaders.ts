// Shaders of the pixel look (pixel-post.ts). The quantize pass compiles a second time with CEL defined for cel shading.
import { CEL_GLSL, HSV_GLSL } from "./cel-glsl.ts";

// Runs at low resolution (lowW x lowH): depth silhouette + ridge highlights + zoom/time-aware hue-shifted
// pixel-art ramp quantization with restrained world-locked Bayer 4x4 dithering. With CEL defined, cel shading's ink
// and light bands take the place of the linework and the value dither.
export const PIXEL_QUANTIZE_FS = `precision highp float;
uniform sampler2D tColor;
uniform highp sampler2D tDepth;
uniform vec2 uLowSize;
uniform vec2 uDitherOrigin;
uniform float uEdgeWeight;
uniform float uReach;
uniform float uNightGlow;
uniform float uToneSteps;
uniform float uHueSteps;
in vec2 vUv;
out vec4 fragColor;

float bayer4(ivec2 p) {
  int x = ((p.x % 4) + 4) % 4;
  int y = ((p.y % 4) + 4) % 4;
  int i = y * 4 + x;
  if (i == 0) return 0.0 / 16.0;
  if (i == 1) return 8.0 / 16.0;
  if (i == 2) return 2.0 / 16.0;
  if (i == 3) return 10.0 / 16.0;
  if (i == 4) return 12.0 / 16.0;
  if (i == 5) return 4.0 / 16.0;
  if (i == 6) return 14.0 / 16.0;
  if (i == 7) return 6.0 / 16.0;
  if (i == 8) return 3.0 / 16.0;
  if (i == 9) return 11.0 / 16.0;
  if (i == 10) return 1.0 / 16.0;
  if (i == 11) return 9.0 / 16.0;
  if (i == 12) return 15.0 / 16.0;
  if (i == 13) return 7.0 / 16.0;
  if (i == 14) return 13.0 / 16.0;
  return 5.0 / 16.0;
}

${HSV_GLSL}
#ifdef CEL
${CEL_GLSL}
#endif

void main() {
  vec4 sampleCol = texture(tColor, vUv);
  if (sampleCol.a < 0.01) { fragColor = vec4(0.0); return; }
  vec3 col = clamp(sampleCol.rgb, 0.0, 1.0);
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float d = texture(tDepth, vUv).r;

#ifdef CEL
  // Cel shading: the full-resolution pass's ink at one texel and its light bands, before the palette and dither.
  if (d < 0.9999) {
    float emissive = smoothstep(0.62, 0.92, lum) * uNightGlow;
    vec3 ink = celInk(tDepth, vUv, 1.0 / uLowSize, d, 1.0);
    // Ink thins out as the camera pulls back, like the pixel look's own linework, so the whole city never turns dark.
    float dark = max(ink.x, 0.45 * ink.z) * uEdgeWeight * (1.0 - 0.85 * emissive);
    float v = max(col.r, max(col.g, col.b));
    col = mix(celTone(col, celBand(v, mix(1.0, 2.0, uNightGlow), 0.1)), col, emissive);
    col = mix(col, col * 0.16, dark);
    col += (col * 0.32 + 0.02) * ink.y * uEdgeWeight * (1.0 - dark) * (1.0 - 0.6 * uNightGlow);
    col = clamp(col, 0.0, 1.0);
  }
#else
  // Depth-derived architectural linework: dark outer silhouettes, bright sunlit roof/cornice ridges,
  // and subtle concave corner occlusion. Masked off bright night windows and lamps so lights stay crisp.
  if (uEdgeWeight > 0.01 && d < 0.9999) {
    vec2 tx = 1.0 / uLowSize;
    float dL = texture(tDepth, vUv - vec2(tx.x, 0.0)).r;
    float dR = texture(tDepth, vUv + vec2(tx.x, 0.0)).r;
    float dU = texture(tDepth, vUv + vec2(0.0, tx.y)).r;
    float dD = texture(tDepth, vUv - vec2(0.0, tx.y)).r;
    float zScale = max(2.0 * uReach, 1.0);
    float farUnits = (max(max(dL, dR), max(dU, dD)) - d) * zScale;
    float silEdge = smoothstep(0.42, 1.20, farUnits) * uEdgeWeight;

    float maxDiff = max(max(abs(dL - d), abs(dR - d)), max(abs(dU - d), abs(dD - d))) * zScale;
    float isInner = 1.0 - smoothstep(0.55, 1.25, maxDiff);
    float curvH = (0.5 * (dL + dR) - d) * zScale;
    float curvV = (0.5 * (dU + dD) - d) * zScale;
    float convex = smoothstep(0.045, 0.18, max(curvH, curvV)) * isInner * uEdgeWeight;
    float concave = smoothstep(0.045, 0.18, max(-curvH, -curvV)) * isInner * uEdgeWeight;

    float emissive = smoothstep(0.62, 0.92, lum) * uNightGlow;
    float darkFactor = (0.34 * silEdge + 0.14 * concave) * (1.0 - 0.85 * emissive);
    col *= 1.0 - darkFactor;
    // Tint convex ridge lift by the surface's own colour so roofs and cornices pop without pale sparkles on foliage.
    vec3 rimTint = col * 0.26 + vec3(0.025, 0.024, 0.020);
    col += rimTint * convex * (1.0 - 0.65 * uNightGlow);
    col = clamp(col, 0.0, 1.0);
  }

#endif

  // Slight pixel-art crispness and colour punch before ramp quantization.
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = clamp(mix(vec3(luma), col, mix(1.16, 1.10, uNightGlow)), 0.0, 1.0);
  vec3 hsv = rgbToHsv(col);

  // World-locked 4x4 Bayer phase for clean, restrained gradient transitions without roof static.
  ivec2 texelTopDown = ivec2(int(floor(gl_FragCoord.x)), int(uLowSize.y) - 1 - int(floor(gl_FragCoord.y)));
  float b = bayer4(texelTopDown - ivec2(uDitherOrigin)) - 0.5;

  // Perceptual gamma-spaced value quantization keeps deep night shadows rich instead of milky grey.
  float gammaV = mix(0.88, 0.78, uNightGlow);
  float vCurve = pow(max(hsv.z, 0.0), gammaV);
#ifdef CEL
  // Flat bands stay flat: no value dither inside them.
  float vDith = vCurve;
#else
  float vDith = clamp(vCurve + b * (0.10 / uToneSteps), 0.0, 1.0);
#endif
  float vQ = pow(floor(vDith * uToneSteps + 0.5) / uToneSteps, 1.0 / gammaV);
  // Keep very dark night shadows deep navy rather than snapping to flat black.
  vQ = max(vQ, mix(0.03, 0.024, uNightGlow));

  // Saturation snaps into crisp pixel-art chroma tiers with a soft low-chroma stone tier so travertine,
  // marble, and limestone stay warm neutral instead of jumping to saturated cream.
  float sQ = 0.0;
  float hQ = hsv.x;
  if (hsv.y > 0.045) {
    float sDith = clamp(hsv.y + b * 0.018, 0.0, 1.0);
    sQ = hsv.y < 0.13 ? 0.08 : clamp(floor(sDith * 5.0 + 0.5) / 5.0, 0.16, 0.96);
    hQ = fract(floor(hsv.x * uHueSteps + 0.5) / uHueSteps);
  }

  vec3 qRgb = hsvToRgb(vec3(hQ, sQ, vQ));

  // Classic pixel-art hue shift: warm sunlit highlights and cool slate/indigo shadows.
  float hiMask = smoothstep(0.58, 0.92, vQ) * (1.0 - 0.5 * uNightGlow);
  float loMask = 1.0 - smoothstep(0.08, 0.42, vQ);
  vec3 warmShift = vec3(1.035, 1.008, 0.945);
  vec3 coolShift = mix(vec3(0.90, 0.95, 1.08), vec3(0.78, 0.87, 1.16), uNightGlow);
  qRgb *= mix(vec3(1.0), warmShift, hiMask);
  qRgb *= mix(vec3(1.0), coolShift, loMask * 0.75);

  fragColor = vec4(clamp(qRgb, 0.0, 1.0), sampleCol.a);
}`;

// Lightweight full-resolution nearest blit with sub-texel pan compensation and depth write for sharp overlays.
export const PIXEL_BLIT_FS = `precision highp float;
uniform sampler2D tQuant;
uniform highp sampler2D tDepth;
uniform vec2 uCssSize;
uniform vec2 uLowSize;
uniform vec2 uSnapErr;
uniform float uPixelSize;
in vec2 vUv;
out vec4 fragColor;
void main() {
  float cssX = vUv.x * uCssSize.x;
  float cssY = (1.0 - vUv.y) * uCssSize.y;
  vec2 texel = floor(vec2(cssX - uSnapErr.x + uPixelSize, cssY - uSnapErr.y + uPixelSize) / uPixelSize);
  vec2 lowUv = vec2((texel.x + 0.5) / uLowSize.x, 1.0 - (texel.y + 0.5) / uLowSize.y);
  vec4 c = texture(tQuant, lowUv);
  gl_FragDepth = c.a < 0.01 ? 1.0 : texture(tDepth, lowUv).r;
  fragColor = c;
}`;
