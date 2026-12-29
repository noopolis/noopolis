// Pitched roofs and exterior stone and plaster for Rome (1), Athens (2) and Pompeii (3).
// Plain strings: no three.js import.
// Sources:
// - Roman tegulae & imbrices: flat pan tiles (~40-60 cm long x 30-45 cm wide) with half-round imbrex cover tiles
//   over vertical seams (Ostia Antica, Villa Borg reconstructions; Journal of Roman Archaeology).
// - Classical Greek Laconian & Corinthian roof tiles: ~60-70 cm long x 50-60 cm wide per the Athenian Agora
//   Pentelic marble Tile Standard (ASCSA Agora XIV; Winter, Greek Architectural Terracottas).
// - Monumental stone: Tiburtine travertine (porous sedimentary bedding) in Rome; Pentelic marble (warm honey
//   iron-oxide patina) and stuccoed poros limestone in Classical Athens.
export { GARDEN_TAG, romeModelChunk } from "./rome-wall-chunks.ts";

export const ancientSurfaceChunk = `
// Roman tegulae & imbrices (or Classical Greek Laconian/Corinthian tile courses) on pitched roofs and tagged
// terracotta roofs. Uses true downslope when pitched and aligns shallow/level Campanian roofs to the street grid.
vec3 ancientRoofTiles(vec3 base, vec3 p, vec3 N) {
  if (N.y <= 0.65) {
    float grit = texture(ancientTile, p.xz * 1.15 + p.y * 0.7).r - 0.5;
    float mottle = texture(ancientTile, p.xy * 0.42 + p.z * 0.35).g - 0.5;
    return base * (0.94 + 0.16 * mottle + 0.12 * grit);
  }
  bool romanTiles = ancientMaterial < 1.5 || ancientMaterial > 2.5;
  float slopeLen = length(N.xz);
  // Real pitched roofs follow their true downslope; shallow compluviate eaves share one grid axis so adjacent
  // triangulated roof faces never show seam jumps.
  vec2 up = slopeLen > 0.075 ? (-N.xz / slopeLen) : vec2(0.2588, 0.9659);
  vec2 across = vec2(-up.y, up.x);
  float s = dot(p.xz, up) / max(N.y, 0.45);
  float t = dot(p.xz, across);
  float fs = fwidth(s) + 1e-5;
  float ft = fwidth(t) + 1e-5;
  // Tile module in city units (2.4 m): Roman pan 46 x 60 cm, Attic pan 49 x 64 cm.
  float tileW = romanTiles ? 0.19 : 0.205;
  float tileL = romanTiles ? 0.25 : 0.265;
  float cols = t / tileW;
  float rows = s / tileL;
  float tilePx = max(ft / tileW, fs / tileL);
  float nearTile = 1.0 - smoothstep(0.26, 0.88, tilePx);
  float u = fract(cols);
  float v = fract(rows);
  float tileVar = roofHash(vec2(floor(cols), floor(rows)));
  float tileWarm = roofHash(vec2(floor(cols) + 17.0, floor(rows) + 31.0));
  float ribVar = roofHash(vec2(floor(cols + 0.5) + 53.0, floor(rows) + 11.0));
  // Half-round imbrex cover tile over each vertical seam (u = 0 / 1) with bright crest and cast leeward shadow.
  float seamDist = min(u, 1.0 - u);
  float ribNorm = clamp(seamDist / 0.18, 0.0, 1.0);
  float imbrexMask = 1.0 - smoothstep(0.15, 0.21, seamDist);
  float imbrexCrest = sqrt(max(1.0 - ribNorm * ribNorm, 0.0));
  float leeShadow = smoothstep(0.14, 0.22, u) * (1.0 - smoothstep(0.27, 0.40, u));
  float oppShadow = smoothstep(0.75, 0.82, u) * (1.0 - smoothstep(0.84, 0.90, u));
  // Horizontal lap step cast by the overlapping tile above (v = 0) and sunlit lower lip edge (v -> 1).
  float lapShadow = smoothstep(0.0, 0.22, v);
  float lipCatch = smoothstep(0.88, 0.98, v) * (1.0 - imbrexMask * 0.5);
  float mottle = texture(ancientTile, p.xz * 0.22).g - 0.5;
  float patchTone = texture(ancientTile, p.xz * 0.075).g - 0.5;
  float grit = texture(ancientTile, p.xz * 1.4).r - 0.5;
  // Kiln-fired clay shifts from pale ochre-terracotta through burnt orange to weathered brown-red.
  vec3 panTint = mix(vec3(0.76, 0.72, 0.67), vec3(1.18, 1.05, 0.88), tileWarm);
  vec3 coverTint = mix(vec3(0.86, 0.81, 0.74), vec3(1.22, 1.11, 0.94), ribVar);
  vec3 tileTint = mix(panTint, coverTint, imbrexMask * 0.65);
  float relief = mix(0.60, 1.06, lapShadow)
    * (0.90 + 0.30 * imbrexCrest - 0.34 * leeShadow - 0.14 * oppShadow + 0.09 * lipCatch)
    * (0.86 + 0.26 * tileVar);
  vec3 broad = base * (0.95 + 0.16 * mottle + 0.14 * patchTone);
  vec3 tiled = base * tileTint * relief * (0.96 + 0.14 * mottle + 0.08 * grit);
  return mix(broad, tiled, nearTile);
}

// Roman pan and cover tiles are common to Rome and Pompeii.
// Only runs on non-traffic exterior geometry when ancientMaterial > 0.5.
vec3 ancientModelSurface(vec3 base, vec3 p, vec3 N) {
  float fp = max(length(fwidth(p)), 1e-4);
  float nearSurf = 1.0 - smoothstep(0.08, 0.38, fp);
  if (nearSurf <= 0.001) return base;

  float slopeLen = length(N.xz);
  bool pitched = N.y > 0.65 && N.y < 0.992 && slopeLen > 0.10;
  bool terracotta = base.r > base.g * 1.12 && base.r > base.b * 1.25;

  // Pitched terracotta roofs (all ancient cities) and Pompeii terracotta house/portico roofs.
  if ((pitched && terracotta) || (ancientMaterial > 2.5 && N.y > 0.65 && terracotta)) {
    return ancientRoofTiles(base, p, N);
  }

  // Flat terracotta / opus signinum (cocciopesto) or earthen terrace roofs (Rome/Athens).
  if (N.y >= 0.992 && terracotta) {
    vec4 tTerrace = texture(ancientTile, p.xz * 0.32);
    float grit = texture(ancientTile, p.xz * 1.45).r - 0.5;
    float stain = tTerrace.g - 0.5;
    return base * mix(1.0, 0.96 + 0.20 * stain + 0.14 * grit, nearSurf);
  }

  // Exterior stone, marble, travertine, plaster & flat roofs on monuments and urban trim:
  // subtle world-space mineral grain and weathering that preserves authored landmark palettes.
  vec2 uv = N.y > 0.72 ? p.xz : (abs(N.x) > abs(N.z) ? p.zy : p.xy);
  vec4 tMid = texture(ancientTile, uv * 0.36);
  vec4 tFine = texture(ancientTile, uv * 1.35);
  float mottle = tMid.g - 0.5;
  float grit = tFine.r - 0.5;
  float luma = dot(base, vec3(0.299, 0.587, 0.114));
  float sat = max(base.r, max(base.g, base.b)) - min(base.r, min(base.g, base.b));
  // Keep saturated polychrome details (e.g. temple friezes, gilding) clean; modulate stone, plaster & flat roofs.
  float mineralMask = 1.0 - smoothstep(0.24, 0.42, sat);
  // Subtle horizontal sedimentary / ashlar bedding on pale vertical stone (travertine/marble).
  float course = 0.0;
  if (abs(N.y) < 0.45 && luma > 0.45 && mineralMask > 0.2) {
    float cDist = min(fract(p.y / 0.26), 1.0 - fract(p.y / 0.26)) * 0.26;
    course = (1.0 - smoothstep(0.004, 0.012, cDist)) * (1.0 - smoothstep(0.025, 0.08, fp));
  }
  float modFactor = 1.0 + (0.11 * mottle + 0.09 * grit) * mineralMask - 0.12 * course;
  if (ancientMaterial > 2.5) {
    // Warm Nocera tuff and stucco on individually modelled buildings, including retaining walls.
    modFactor += 0.26 * mottle + 0.24 * grit + 0.20 * (tMid.r - 0.5);
  }
  return base * mix(1.0, modFactor, nearSurf);
}
`;
