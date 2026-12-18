// Pitched roofs and exterior stone and plaster for Rome (1), Athens (2) and Pompeii (3).
// Plain strings: no three.js import.
// Sources:
// - Roman tegulae & imbrices: flat pan tiles (~40-60 cm long x 30-45 cm wide) with half-round imbrex cover tiles
//   over vertical seams (Ostia Antica, Villa Borg reconstructions; Journal of Roman Archaeology).
// - Classical Greek Laconian & Corinthian roof tiles: ~60-70 cm long x 50-60 cm wide per the Athenian Agora
//   Pentelic marble Tile Standard (ASCSA Agora XIV; Winter, Greek Architectural Terracottas).
// - Monumental stone: Tiburtine travertine (porous sedimentary bedding) in Rome; Pentelic marble (warm honey
//   iron-oxide patina) and stuccoed poros limestone in Classical Athens.

export const ancientSurfaceChunk = `
// Roman pan and cover tiles are common to Rome and Pompeii.
// Only runs on non-traffic exterior geometry when ancientMaterial > 0.5.
vec3 ancientModelSurface(vec3 base, vec3 p, vec3 N) {
  float fp = max(length(fwidth(p)), 1e-4);
  float nearSurf = 1.0 - smoothstep(0.08, 0.34, fp);
  if (nearSurf <= 0.001) return base;

  bool romanTiles = ancientMaterial < 1.5 || ancientMaterial > 2.5;
  float slopeLen = length(N.xz);
  bool pitched = N.y > 0.65 && N.y < 0.992 && slopeLen > 0.10;
  bool terracotta = base.r > base.g * 1.12 && base.r > base.b * 1.25;

  // Pitched terracotta roofs: Roman tegulae/imbrices or Classical Greek Laconian/Corinthian tile courses.
  if (pitched && terracotta) {
    vec2 up = -N.xz / slopeLen;
    vec2 across = vec2(-up.y, up.x);
    float s = dot(p.xz, up) / max(N.y, 0.45);
    float t = dot(p.xz, across);
    float fs = fwidth(s) + 1e-5;
    float ft = fwidth(t) + 1e-5;
    // Tile module in city units (2.4 m): Roman pan 40 x 54 cm, Attic pan 44 x 59 cm.
    float tileW = romanTiles ? 0.165 : 0.185;
    float tileL = romanTiles ? 0.225 : 0.245;
    float cols = t / tileW;
    float rows = s / tileL;
    float nearTile = 1.0 - smoothstep(0.18, 0.58, max(ft / tileW, fs / tileL));
    float u = fract(cols);
    float v = fract(rows);
    float tileVar = roofHash(vec2(floor(cols), floor(rows)));
    float tileWarm = roofHash(vec2(floor(cols) + 17.0, floor(rows) + 31.0));
    // Raised cover-tile rib (imbrex / kalypter) centred on u = 0/1 seam + horizontal overlap shadow at v = 0.
    float seamDist = min(u, 1.0 - u);
    float imbrex = 1.0 - smoothstep(0.10, 0.22, seamDist);
    float imbrexShade = smoothstep(0.0, 0.14, u) * (1.0 - smoothstep(0.18, 0.30, u));
    float lapShadow = smoothstep(0.0, 0.18, v);
    float mottle = texture(ancientTile, p.xz * 0.26).g - 0.5;
    // Kiln-fired terracotta shifts between warm ochre-orange, brick red and darker fired clay.
    vec3 tileTint = mix(vec3(0.88, 0.85, 0.82), vec3(1.12, 1.04, 0.94), tileWarm);
    float relief = mix(0.76, 1.02, lapShadow) * (0.94 + 0.16 * imbrex - 0.10 * imbrexShade) * (0.91 + 0.18 * tileVar);
    vec3 tiled = base * tileTint * relief * (0.95 + 0.12 * mottle);
    return mix(base * (0.96 + 0.10 * mottle), tiled, nearTile);
  }

  // Flat terracotta / opus signinum (cocciopesto) or earthen terrace roofs.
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
