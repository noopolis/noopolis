// GLSL3 helper chunk for the detailed look's facades: observer-gated procedural surface relief (albedo modulation,
// tangent-space normal bump, roughness specular, cavity occlusion, sill/cornice contact shadows) and parallax
// interior-mapped rooms behind windows. Plain strings: no three.js import.

export const facadeDetailChunk = `
uniform highp sampler2DArray detailAlb;
uniform highp sampler2DArray detailNrm;
uniform vec3 viewFront;

// Tangent frame aligned with +along (T) and +up (B) on a vertical or gabled wall.
mat3 wallFrame(vec3 N, vec3 p, float along) {
  vec3 upAxis = abs(N.y) < 0.96 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 B = normalize(upAxis - N * dot(upAxis, N));
  vec3 T = normalize(cross(B, N));
  vec3 gAlong = dFdx(p) * dFdx(along) + dFdy(p) * dFdy(along);
  if (dot(T, gAlong) < 0.0) T = -T;
  return mat3(T, B, N);
}

// Samples procedural masonry/stone/plaster relief near the camera; returns perturbed normal and cavity/roughness.
vec3 sampleWallSurface(
  vec3 baseAlbedo, vec3 N, mat3 frame, float style, float seed, float along, float bay, float up, float obs,
  out vec3 outN, out float outRough, out float outCavity
) {
  outN = N;
  outRough = 0.84;
  outCavity = 1.0;
  if (obs <= 0.001 || style > 6.5) return baseAlbedo;
  float pick = rand(seed, 3.0, 11.0);
  float layer = 3.0;
  float tile = 2.4;
  float bump = 0.45;
  if (style < 0.5) {
    layer = pick < 0.5 ? 3.0 : 2.0;
    tile = layer < 2.5 ? 1.5 : 2.4;
    bump = layer < 2.5 ? 0.52 : 0.34;
  } else if (style > 5.5) {
    layer = 2.0; tile = 1.5; bump = 0.56;
  } else if (style > 3.5 && style < 4.5) {
    layer = 1.0; tile = 1.85; bump = 0.55;
  } else if (style > 2.5 && style < 3.5) {
    layer = pick < 0.48 ? 1.0 : 3.0;
    tile = layer < 1.5 ? 1.9 : 2.5;
    bump = layer < 1.5 ? 0.48 : 0.35;
  } else {
    layer = pick < 0.38 ? 2.0 : (pick < 0.72 ? 3.0 : 1.0);
    tile = layer < 1.5 ? 1.85 : (layer < 2.5 ? 1.45 : 2.4);
    bump = layer < 2.5 ? 0.54 : 0.36;
  }
  vec2 uv = vec2(along * bay / tile + seed * 0.137, up / tile + seed * 0.073);
  vec3 modAlb = texture(detailAlb, vec3(uv, layer)).rgb * 2.0;
  vec4 nrm = texture(detailNrm, vec3(uv, layer));
  vec2 nxy = (nrm.xy * 2.0 - 1.0) * bump * obs;
  outN = normalize(frame * vec3(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.12))));
  outRough = nrm.z;
  outCavity = mix(1.0, nrm.w, 0.58 * obs);
  float baseWeather = mix(0.84, 1.0, smoothstep(0.0, 1.35, up));
  return baseAlbedo * mix(vec3(1.0), modAlb, 0.62 * obs) * outCavity * mix(1.0, baseWeather, obs);
}

// Parallax-recessed window reveal and 3D interior-mapped room behind the pane.
vec3 interiorWindow(
  vec3 wallBase, vec3 dayGlass, vec3 warm, vec3 N, mat3 frame,
  float seed, float col, float k, float bay, float h, float style,
  float x, float y, float lo, float hi, float hw, float f,
  bool lit, bool redLit, bool classical, vec3 tint, float shadowVis, float obs
) {
  vec2 q = vec2(x, y - (lo + hi) * 0.5);
  vec2 hf = max(vec2(hw - f, (hi - lo) * 0.5 - f), vec2(0.03));
  vec3 vt = vec3(dot(viewFront, frame[0]), dot(viewFront, frame[1]), max(dot(viewFront, N), 0.15));
  float recess = classical ? 0.14 : (style > 6.5 ? 0.025 : 0.095);
  vec2 pin = q - (vt.xy / vt.z) * recess;
  if (abs(pin.x) > hf.x || abs(pin.y) > hf.y) {
    // Window jamb / sill / lintel reveal.
    float reveal = pin.y < -hf.y ? 1.06 : (pin.y > hf.y ? 0.54 : 0.72);
    return wallBase * reveal;
  }
  float h2 = rand(seed, col, k + 19.0);
  float h3 = rand(seed, col, k + 43.0);
  bool ground = k < 0.5;
  float D = ground ? 1.85 : 1.30;
  vec3 ro = vec3(pin.x, y, 0.0);
  vec3 rd = -vt;
  rd.z = min(rd.z, -0.06);
  float hx = max(bay * 0.48, hf.x + 0.04);
  float tx = (sign(rd.x) * hx - ro.x) / (abs(rd.x) < 1e-4 ? 1e-4 : rd.x);
  float ty = ((rd.y > 0.0 ? h : 0.0) - ro.y) / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y);
  float tz = D / (-rd.z);
  float th = min(min(tx, ty), tz);
  vec3 hp = ro + rd * th;

  vec3 paper = mix(
    mix(vec3(0.68, 0.56, 0.44), vec3(0.42, 0.52, 0.50), step(0.58, h3)),
    vec3(0.76, 0.68, 0.55),
    step(0.82, h2 * 1.2)
  );
  vec3 rc;
  if (th == tz) {
    // Back wall with subtle striped wallpaper, furniture silhouette, framed art, or shop shelves.
    rc = paper * (0.92 + 0.08 * step(0.5, fract(hp.x * 4.5)));
    float fur = step(abs(hp.x - (h3 - 0.5) * hx), 0.26) * step(hp.y, 0.48 + h2 * 0.42);
    rc = mix(rc, vec3(0.14, 0.09, 0.06), fur);
    float pic = step(abs(hp.x + (h2 - 0.5) * hx), 0.16) * step(abs(hp.y - h * 0.62), 0.14);
    rc = mix(rc, vec3(0.82, 0.72, 0.52), pic);
    if (ground) {
      float shelf = step(0.45, fract(hp.y * 3.6)) * step(0.22, fract(hp.x * 5.2 + floor(hp.y * 3.6) * 0.37));
      rc = mix(rc, vec3(0.66, 0.40, 0.22) * (0.65 + 0.55 * h3), shelf * 0.75);
    }
  } else if (th == ty) {
    // Ceiling above, planked floor below.
    rc = rd.y > 0.0 ? vec3(0.78, 0.74, 0.66) : vec3(0.28, 0.17, 0.10) * (0.85 + 0.25 * step(0.5, fract(hp.x * 5.5)));
  } else {
    // Side walls.
    rc = paper * 0.68;
    if (ground) {
      float item = step(0.45, fract(hp.y * 3.2)) * step(0.20, fract(hp.z * 3.5));
      rc = mix(rc, vec3(0.62, 0.34, 0.20), item * 0.7);
    } else {
      rc *= 1.0 - 0.32 * step(abs(hp.y - h * 0.55), 0.32) * step(abs(hp.z + D * 0.48), 0.35);
    }
  }

  // Interior ceiling lamp pool.
  vec3 lampPos = vec3((h2 - 0.5) * hx * 0.6, h * 0.78, -D * 0.48);
  float lampDist = length(hp - lampPos);
  float lamp = 1.0 / (1.0 + lampDist * lampDist * 1.35);

  vec3 roomTint = redLit ? vec3(1.0, 0.10, 0.22) * tint : warm;
  float litPower = (ground ? 1.85 : 1.55) * (0.32 + 1.50 * lamp);
  vec3 nightRoom = (lit || redLit)
    ? rc * roomTint * litPower
    : rc * (0.04 + 0.12 / (1.0 + 0.8 * max(-hp.z, 0.0))) + vec3(0.01, 0.014, 0.024);

  // Soft curtains along upper residential window edges (modern facades only).
  if (!classical && h3 < 0.44 && !ground && style < 3.5) {
    float cur = smoothstep(0.52, 0.62, abs(pin.x) / hf.x + 0.05 * sin(pin.x * 42.0));
    vec3 cc = mix(vec3(0.64, 0.18, 0.14), vec3(0.86, 0.78, 0.62), step(0.22, h3));
    vec3 curLit = (lit || redLit) ? cc * roomTint * 0.72 : cc * (0.08 + 0.18 * (1.0 - nightGlow));
    nightRoom = mix(nightRoom, curLit * (0.85 + 0.15 * sin(pin.x * 42.0)), cur);
  }

  // Daytime room depth + subtle Fresnel sky reflection on glass (classical openings stay unglazed and shadowed).
  vec3 dayRoom = rc * (classical ? (0.09 + 0.22 / (1.0 + 0.9 * max(-hp.z, 0.0))) : (0.14 + 0.32 / (1.0 + 0.75 * max(-hp.z, 0.0))));
  vec3 dayPane = dayRoom;
  if (!classical) {
    float ndv = clamp(dot(N, viewFront), 0.0, 1.0);
    float fresnel = 0.10 + 0.34 * pow(1.0 - ndv, 3.0);
    vec3 skyRefl = mix(dayGlass, sunSkyTint * 0.95 + vec3(0.08), 0.55);
    dayPane = mix(dayRoom, skyRefl, fresnel);
    if (sunShadowParams.x >= -0.5 && shadowVis > 0.05) {
      vec3 H = normalize(viewFront + sunDir);
      float spec = pow(max(dot(N, H), 0.0), 28.0) * shadowVis * (1.0 - nightGlow);
      dayPane += sunColor * spec * 0.45;
    }
  }

  vec3 paneCol = mix(dayPane, nightRoom, (lit || redLit) ? nightGlow : nightGlow * 0.65);
  return mix(mix(dayGlass, lit || redLit ? roomTint : dayGlass, nightGlow), paneCol, obs);
}
`;
