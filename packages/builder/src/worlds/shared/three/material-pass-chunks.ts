// GLSL3 chunks for the opt-in cinematic material pass: scale-correct filtered roof
// roughness/Fresnel separation, architectural glazing reflection, and facade edge contact occlusion.
// Live daylight (sunCinematic.x = 0) shares the texture and gloss but not the film's cool tints, so a grey roof stays grey.
// Plain strings: no three.js import. Every detail band is fwidth-filtered to prevent motion shimmer.

export const roofMaterialChunk = `
uniform float materialPass;
uniform vec4 viewEye;

// Optical material separation for tagged roofs (pantile, glazed, slate, zinc, bitumen) and untagged
// roof planes (Paris zinc/slate mansards, Tokyo flat slabs, landmark roofs) at aerial and near LODs.
vec3 roofMaterialResponse(vec3 shaded, vec3 base, vec3 p, vec3 N, float cover, float shadowVis) {
  if (materialPass <= 0.0 || sunShadowParams.x < -0.5) return shaded;
  vec3 original = shaded;
  bool tagged = cover > 0.5 && cover < 5.5;
  if (!tagged && N.y < 0.22) return shaded;

  vec3 V = viewEye.w > 0.5
    ? normalize(viewEye.xyz - p)
    : normalize(vec3(-viewAway.x * cos(viewTilt), sin(viewTilt), -viewAway.y * cos(viewTilt)));
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float ndl = max(dot(N, sunDir), 0.0);
  float px = max(length(fwidth(p.xz)), 1e-4);
  float day = 1.0 - clamp(nightGlow, 0.0, 1.0);

  // Coarse world-space macro weathering (~14m and ~32m wavelengths): alias-free at every aerial zoom.
  float macroA = roofNoise(p.xz * 0.14);
  float macroB = roofNoise(p.xz * 0.32 + vec2(7.3, 13.1));
  float midVis = 1.0 - smoothstep(0.18, 0.55, px);

  float rough = 0.78;
  float f0 = 0.035;
  float sheenWeight = 0.22;
  vec3 sheenTint = vec3(1.0);
  float toneMod = 1.0 + (macroA - 0.5) * 0.08 + (macroB - 0.5) * 0.05 * midVis;

  if (tagged) {
    if (cover < 1.5) {
      // Clay pantile: warm matte terracotta with subtle course warmth and low specular.
      rough = 0.78; f0 = 0.035; sheenWeight = 0.18; sheenTint = vec3(1.04, 0.97, 0.90);
      float tilt = length(roofLay);
      vec2 up = tilt > 0.01 ? roofLay / tilt : vec2(0.0, 1.0);
      float band = sin(dot(p.xz, up) * 14.0) * 0.5 + 0.5;
      float bandVis = 1.0 - smoothstep(0.06, 0.18, px);
      toneMod *= 0.97 + 0.06 * mix(0.5, band, bandVis);
    } else if (cover < 2.5) {
      // Glazed black pantile: crisp ceramic sheen and bright sky Fresnel separation.
      rough = 0.28; f0 = 0.065; sheenWeight = 0.58; sheenTint = vec3(0.94, 0.98, 1.06);
      toneMod *= 0.95 + 0.08 * macroA;
    } else if (cover < 3.5) {
      // Natural slate: cool mineral satin sheen.
      rough = 0.44; f0 = 0.055; sheenWeight = 0.42; sheenTint = vec3(0.90, 0.96, 1.06);
      toneMod *= 0.94 + 0.10 * macroA;
    } else if (cover < 4.5) {
      // Standing-seam zinc: cool semi-metallic sheen with filtered panel modulation.
      rough = 0.34; f0 = 0.13; sheenWeight = 0.62; sheenTint = vec3(0.88, 0.95, 1.05);
      float tilt = length(roofLay);
      vec2 up = tilt > 0.01 ? roofLay / tilt : vec2(0.0, 1.0);
      vec2 across = vec2(-up.y, up.x);
      float seamCoord = dot(p.xz, across) * 3.2;
      float seamVis = 1.0 - smoothstep(0.14, 0.42, fwidth(seamCoord));
      float seam = 1.0 - 0.12 * smoothstep(0.88, 1.0, fract(seamCoord));
      toneMod *= mix(1.0, seam, seamVis);
    } else {
      // Bitumen / gravel flat roof: dark matte membrane with subtle weathering patches.
      rough = 0.88; f0 = 0.025; sheenWeight = 0.12; sheenTint = vec3(0.95, 0.96, 0.98);
      toneMod *= 0.92 + 0.14 * macroA;
    }
  } else {
    // Untagged roofs (Paris zinc/slate mansards, Westerkerk slate, Tokyo flat roofs).
    float lum = dot(base, vec3(0.299, 0.587, 0.114));
    float hiC = max(base.r, max(base.g, base.b));
    float loC = min(base.r, min(base.g, base.b));
    float sat = hiC - loC;
    bool sloped = N.y < 0.96;
    if (sat < 0.10) {
      if (lum > 0.34) {
        // Light-to-mid cool gray (Paris zinc mansards/flats, Tokyo concrete/metal roofs).
        bool coolMetal = (base.b >= base.r - 0.015) || sloped;
        rough = coolMetal ? (sloped ? 0.36 : 0.44) : 0.72;
        f0 = coolMetal ? (sloped ? 0.12 : 0.085) : 0.035;
        sheenWeight = coolMetal ? (sloped ? 0.58 : 0.40) : 0.18;
        sheenTint = coolMetal ? vec3(0.86, 0.94, 1.06) : vec3(0.98, 0.98, 0.99);
        // Subtle cool-mineral separation so Paris zinc roofs read distinctly from warm limestone walls.
        if (coolMetal) shaded *= mix(vec3(1.0), vec3(0.88, 0.94, 1.05), day * 0.85 * sunCinematic.x);
        float panelCoord = (p.x * 0.72 + p.z * 0.69) * 1.1;
        float panelVis = 1.0 - smoothstep(0.18, 0.52, fwidth(panelCoord));
        float panel = mix(0.90, 0.94, sunCinematic.x) + 0.11 * smoothstep(0.0, 0.15, fract(panelCoord)) * (1.0 - smoothstep(0.88, 1.0, fract(panelCoord)));
        toneMod *= mix(1.0, panel, panelVis * (coolMetal ? 0.90 : 0.45));
      } else {
        // Dark slate (Paris slate, Westerkerk slate, Tokyo Station slate).
        rough = 0.44; f0 = 0.06; sheenWeight = 0.45; sheenTint = vec3(0.88, 0.95, 1.08);
        toneMod *= 0.94 + 0.11 * macroA;
      }
    } else if (base.r > base.g + 0.07) {
      // Warm clay / terracotta untagged roof.
      rough = 0.78; f0 = 0.035; sheenWeight = 0.18; sheenTint = vec3(1.04, 0.97, 0.90);
    } else {
      rough = 0.68; f0 = 0.04; sheenWeight = 0.22;
    }
  }

  sheenTint = mix(vec3(1.0), sheenTint, sunCinematic.x);
  vec3 outCol = shaded * toneMod;

  // Schlick Fresnel sky reflection on roof planes, strongest on glazed tile, slate, and zinc.
  float fresnel = f0 + (1.0 - f0) * pow(1.0 - ndv, 4.0);
  vec3 skyRefl = mix(sunSkyTint, sunAmbient, 0.36) * (0.85 + 0.25 * sunGrade.w) * sheenTint;
  skyRefl = mix(vec3(dot(skyRefl, vec3(0.2126, 0.7152, 0.0722))), skyRefl, sunCinematic.x);
  float reflAmt = clamp(fresnel * sheenWeight * (0.45 + 0.55 * shadowVis), 0.0, 0.42) * mix(0.14, 1.0, day);
  outCol = mix(outCol, max(outCol, skyRefl), reflAmt);

  // Energy-conserving Blinn-Phong sun specular gated by shadow and daylight.
  if (ndl > 0.01 && shadowVis > 0.02 && day > 0.01) {
    vec3 H = normalize(V + sunDir);
    float ndh = max(dot(N, H), 0.0);
    float shininess = mix(42.0, 6.0, rough);
    float specNorm = mix(0.36, 0.03, rough);
    float spec = pow(ndh, shininess) * specNorm * smoothstep(0.0, 0.18, ndl) * shadowVis * day * mix(0.5, 1.0, sunCinematic.x);
    outCol += sunColor * sheenTint * spec * (0.55 + 0.45 * fresnel);
  }
  return mix(original, outCol, materialPass);
}
`;

export const facadeMaterialChunk = `
uniform float materialPass;

// View-dependent Fresnel sky reflection and directional sun specular for facade glazing at every LOD.
// Keeps Tokyo curtain walls and Amsterdam/Paris windows crisp and reflective without subpixel shimmer.
vec3 facadeGlassResponse(
  vec3 dayGlass, vec3 N, vec3 p, float style, float seed, float col, float k, float up, float roof, float cell, float shadowVis
) {
  if (materialPass <= 0.0 || sunShadowParams.x < -0.5) return dayGlass;
  vec3 V = viewEye.w > 0.5
    ? normalize(viewEye.xyz - p)
    : normalize(vec3(-viewAway.x * cos(viewTilt), sin(viewTilt), -viewAway.y * cos(viewTilt)));
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float day = 1.0 - clamp(nightGlow, 0.0, 1.0);
  bool curtain = style > 6.5;

  // Deeper glass body creates crisp contrast against warm limestone, brick, and steel mullions.
  vec3 body = curtain ? dayGlass * vec3(0.56, 0.68, 0.80) : dayGlass * vec3(0.70, 0.75, 0.82);

  // Per-pane micro-tilt reflection variation, smoothly faded out by cell so distant glass never shimmers.
  float paneJitter = (rand(seed, col, k + 41.0) - 0.5) * cell;
  vec3 R = reflect(-V, N);
  // Aerial views look downward (R.y < 0), so combine reflected elevation with facade height gradient
  // (upper storeys catch bright sky scatter, lower storeys reflect urban canyon bounce).
  float elev = clamp(up / max(roof, 2.5), 0.0, 1.0);
  float skyMix = clamp(smoothstep(-0.35, 0.35, R.y) * 0.55 + elev * 0.55 + paneJitter * 0.20, 0.0, 1.0);
  vec3 skyCol = mix(sunSkyTint, sunAmbient, 0.18) * (1.05 + 0.30 * sunGrade.w) * vec3(0.92, 0.97, 1.06);
  vec3 groundBounce = sunAmbient * vec3(0.42, 0.47, 0.54);
  vec3 envRefl = mix(groundBounce, skyCol, skyMix);
  envRefl *= 1.0 + paneJitter * (curtain ? 0.34 : 0.18);

  float f0 = curtain ? 0.24 : 0.10;
  float fresnel = f0 + (1.0 - f0) * pow(1.0 - ndv, 3.0);
  float reflWeight = curtain ? clamp(0.32 + 0.58 * fresnel, 0.32, 0.80) : clamp(0.16 + 0.44 * fresnel, 0.16, 0.56);
  vec3 outCol = mix(body, envRefl, reflWeight * mix(0.16, 1.0, day));

  // Directional sun specular glint on sunlit glass panes.
  float ndl = max(dot(N, sunDir), 0.0);
  if (ndl > 0.01 && shadowVis > 0.02 && day > 0.01) {
    vec3 H = normalize(V + sunDir);
    float ndh = max(dot(N, H), 0.0);
    float tight = pow(ndh, curtain ? 44.0 : 32.0) * (curtain ? 0.72 : 0.42);
    float broad = pow(ndh, curtain ? 10.0 : 8.0) * (curtain ? 0.18 : 0.08);
    outCol += sunColor * (tight + broad) * smoothstep(0.0, 0.16, ndl) * shadowVis * day * (0.45 + 0.55 * fresnel);
  }
  return mix(dayGlass, outCol, materialPass * mix(0.3, 1.0, sunCinematic.x));
}

// Architectural edge contact (street plinth grounding, eave/cornice shadow) and subtle macro wall variation.
float facadeContactFactor(float up, float roof, float style, float seed) {
  if (materialPass <= 0.0) return 1.0;
  bool curtain = style > 6.5;
  float foot = mix(curtain ? 0.90 : 0.83, 1.0, smoothstep(0.0, 0.95, up));
  float eave = mix(curtain ? 0.91 : 0.82, 1.0, smoothstep(0.0, 0.55, max(roof - up, 0.0)));
  float buildTone = 0.97 + 0.06 * rand(seed, 5.0, 19.0);
  return mix(1.0, foot * eave * buildTone, materialPass);
}

// Distant merged-block roof material response (BLOCK_ROOFS path in facade-detail-chunks.ts).
vec3 blockRoofMaterialResponse(vec3 shaded, vec3 base, vec3 p, vec3 N, float shadowVis) {
  if (materialPass <= 0.0 || sunShadowParams.x < -0.5) return shaded;
  vec3 V = viewEye.w > 0.5
    ? normalize(viewEye.xyz - p)
    : normalize(vec3(-viewAway.x * cos(viewTilt), sin(viewTilt), -viewAway.y * cos(viewTilt)));
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float day = 1.0 - clamp(nightGlow, 0.0, 1.0);
  float lum = dot(base, vec3(0.299, 0.587, 0.114));
  float sat = max(base.r, max(base.g, base.b)) - min(base.r, min(base.g, base.b));
  bool coolSlateOrZinc = sat < 0.10 && (base.b >= base.r - 0.015 || lum <= 0.36);
  vec3 outCol = coolSlateOrZinc ? shaded * mix(vec3(1.0), vec3(0.88, 0.94, 1.05), day * 0.8 * sunCinematic.x) : shaded;
  float fresnel = (coolSlateOrZinc ? 0.09 : 0.03) + 0.91 * pow(1.0 - ndv, 4.0);
  vec3 skyRefl = mix(sunSkyTint, sunAmbient, 0.38) * (0.85 + 0.25 * sunGrade.w);
  skyRefl = mix(vec3(dot(skyRefl, vec3(0.2126, 0.7152, 0.0722))), skyRefl, sunCinematic.x);
  float reflAmt = clamp(fresnel * (coolSlateOrZinc ? 0.42 : 0.16) * (0.45 + 0.55 * shadowVis), 0.0, 0.35) * mix(0.14, 1.0, day);
  return mix(shaded, mix(outCol, max(outCol, skyRefl), reflAmt), materialPass);
}
`;
