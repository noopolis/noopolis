// Ground and paving for Rome (1), Athens (2) and Pompeii (3). See docs/cities/ancient-materials.md.
// Sources:
// - Rome selce/basoli polygonal leucitite paving: 40-65 cm blocks (scaled to 0.30 u = 72 cm for street-view clarity),
//   worn domed crowns, cart-rut polish and sandy pozzolana joints (Via Sacra / Forum Romanum excavations; LTUR).
// - Rome Forum travertine flagstones (lapis Tiburtinus): ~0.8-1.5 m rectangular coursed slabs (0.38 x 0.62 u),
//   porous sedimentary bedding and warm ivory-buff tonal variation (LTUR "Forum Romanum"; Soprintendenza reports).
// - Athens Panathenaic Way & Agora roads: hard-packed Attic earth, crushed limestone gravel and potsherds with
//   wheel tracks, NOT stone-paved in 400 BC (ASCSA Agora XIV, Thompson & Wycherley 1972; Shear Jr.).
// - Acropolis / Areopagus / Pnyx & Roman hill slopes: slope-aware crystalline limestone / volcanic tuff strata.

export { romeGroundChunk, romeGroundState } from "./rome-ground-chunks.ts";
/** What `ancientMaterial` is for Pompeii (3) in the detailed look. */
export const POMPEII_DETAILED = 3.5;

export const ancientUniforms = `
uniform float ancientMaterial;
uniform sampler2D ancientTile;
// Pompeii in the detailed look carries ${POMPEII_DETAILED}: its closer stone and ground are drawn in no other look.
bool pompeiiDetailed() { return ancientMaterial > 3.25; }
`;

export const ancientStoneChunk = `
// Do not rely on 32-bit integer precision for cell positions in mobile ground fragments.
float lavaHash(vec2 p) {
  vec3 h = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973));
  h += dot(h,h.yzx + 33.33);
  return fract((h.x + h.y) * h.z);
}
// Domain-warped organic polygonal basalt (selce / basoli) with cell id, edge distance and crown dome factor.
vec4 ancientBasoli(vec2 p, float s) {
  vec2 w = p + (texture(ancientTile, p * 0.42).rg - 0.5) * (s * 0.18);
  if (ancientMaterial > 2.5) {
    // Organic warp breaks grid regularity; finer chip warp gives hand-fitted Vesuvian lava boulders.
    vec2 warp = texture(ancientTile, p * .31).gr - .5;
    vec2 chip = texture(ancientTile, p * 1.38).rg - .5;
    w = p + warp * vec2(.24, .18) * s + chip * .045 * s;
  }
  vec2 q = w / s, g = floor(q), f = fract(q);
  float d1 = 8.0, d2 = 8.0;
  vec2 id = g;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 b = vec2(float(i), float(j)), cell = g + b;
      vec2 jitter = 0.14 + 0.72 * vec2(hash(cell * 1.37 + 4.1), hash(cell * 2.23 + 9.7));
      if (ancientMaterial > 2.5)
        jitter = .10 + .80 * vec2(lavaHash(cell), lavaHash(cell + 71.29));
      vec2 r = b + jitter - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = cell; }
      else if (d < d2) { d2 = d; }
    }
  }
  float edge = (sqrt(d2) - sqrt(d1)) * 0.5 * s;
  float dome = smoothstep(0.0, s * 0.28, edge);
  return vec4(id, edge, dome);
}

`;

export const ancientGroundChunk = `
${ancientStoneChunk}
// Loose stones on beaten earth, one to some of the cells 'size' units wide: colour, and how much of the earth it hides.
vec4 looseStones(vec2 p, float size, float few, vec3 c) {
  vec2 g = p / size, cell = floor(g);
  float h = hash(cell + 3.7), here = step(few, h), r = .07 + .15 * hash(cell + 47.);
  vec2 d = (fract(g) - .3 - .4 * vec2(hash(cell + 11.), hash(cell + 29.))) * mat2(.8, .6, -.6, .8) * vec2(1., 1.2 + .7 * hash(cell + 5.));
  float stone = here * (1. - smoothstep(r * .82, r, length(d)));
  vec2 sun = sunDir.xz * mat2(.8, .6, -.6, .8);
  float shade = here * (1. - smoothstep(r * .7, r * 1.5, length(d + sun * r * .8)));
  vec3 tone = mix(vec3(.45,.42,.38), vec3(.73,.69,.61), hash(cell + 61.)) * (.92 + .5 * dot(d, sun) / r * .5);
  return vec4(mix(c * (1. - .34 * shade), tone, stone), max(stone, shade));
}
// The two ruts of carts, 1.4 m apart, that wander along the open ground and fade out where the earth is hard: how deep
// (0 to 1) and, below 0, the crumbled rim beside them.
float cartRuts(vec2 p, float px) {
  vec2 q = vec2(dot(p, vec2(.499,.867)), dot(p, vec2(-.867,.499)));
  float lane = q.y + 1.9 * (texture(ancientTile, vec2(q.x * .011, .37)).g - .5) + .5 * (texture(ancientTile, vec2(q.x * .037, .71)).g - .5);
  float row = floor(lane / 3.1), at = abs(fract(lane / 3.1) - .5) * 3.1;
  float worn = smoothstep(.52, .64, texture(ancientTile, vec2(q.x * .021 + hash(vec2(row, 3.)), row * .31)).g);
  float off = abs(at - .29), wide = .034 + .5 * px;
  return worn * (1. - smoothstep(wide * .55, wide, off) - .55 * smoothstep(wide * .8, wide * 1.2, off) * (1. - smoothstep(wide * 1.2, wide * 2.2, off))) * min(1., .034 / wide + .25);
}
// The plain of the Sarno outside the walls of Pompeii at the end of summer, in the parcels of a Roman survey: vines in
// rows, olives in a grid, stubble and ploughed earth, paler and bluer toward the hills.
vec3 sarnoFields(vec3 c, vec2 p, float px, float broad, float slope) {
  float outside = smoothstep(1.02, 1.22, max(abs(p.x) / 276., abs(p.y) / 155.));
  if (outside <= 0.) return c;
  vec2 q = vec2(dot(p, vec2(.9703, .2419)), dot(p, vec2(-.2419, .9703))) + 5. * (broad - .5), size = vec2(46., 34.), cell = floor(q / size), in01 = fract(q / size);
  float kind = hash(cell + 3.), row = hash(cell + 11.) > .5 ? q.x : q.y, rows = mix(.5, .5 + .5 * sin(row * 2.6), sharp(.9, px));
  float crowns = mix(.36, 1. - smoothstep(.22, .36, length(fract(q / 3.4) - .5)), sharp(.8, px));
  vec3 field = kind < .38 ? mix(vec3(.50, .44, .31), vec3(.33, .37, .19), .25 + .6 * rows) : kind < .68 ? mix(vec3(.57, .52, .36), vec3(.36, .40, .26), .85 * crowns)
    : kind < .86 ? vec3(.65, .58, .39) : vec3(.50, .42, .31) * (.94 + .12 * rows);
  vec2 rim = min(in01, 1. - in01) * size;
  field = mix(vec3(.40, .39, .25), field, smoothstep(.5, 1.1 + px, min(rim.x, rim.y)));
  field *= .90 + .20 * broad;
  field = mix(field, vec3(.58, .62, .63), .5 * smoothstep(600., 3600., length(p)));
  return mix(c, field, outside * .85 * (1. - smoothstep(.05, .22, slope)));
}
// Modern cities bypass this path.
vec3 ancientGround(vec3 c, float code, vec2 u, vec2 p, float px, float n, vec3 groundN) {
  bool pompeii = ancientMaterial > 2.5;
  bool isRome = ancientMaterial < 1.5;
  vec4 tNear = texture(ancientTile, p * 0.95);
  vec4 tMid = texture(ancientTile, p * 0.24);
  vec4 tBroad = texture(ancientTile, p * 0.065);
  float grit = tNear.r - 0.5;
  float mottle = (tMid.g - 0.5) * 0.65 + (tBroad.g - 0.5) * 0.35;
  float close = sharp(0.20, px);
  // Coarse inclusions in lime, tuff and crushed tile stay visible beyond individual sand grains.
  float aggregate = (tNear.g - 0.5) * 0.095 + (tMid.r - 0.5) * 0.084 + grit * 0.108;
  // Fine, honed limestone scatters less than crushed tile. As direct sunlight fades, keep
  // the small cavities in the rough matrix visible under the cooler, weaker ambient light.
  float lowSun = 1. - smoothstep(.0, .48, sunDir.y);
  if (pompeii) {
    float roughness = code == 19. ? .83 + .68 * lowSun : code == 14. ? 1.10 + .78 * lowSun : 1.;
    c *= 1. + roughness * aggregate * close;
  }

  // Code 0: bare terrain & hillsides (Palatine/Capitoline tuff in Rome; Acropolis/Areopagus limestone in Athens).
  if (code < 0.5) {
    float slope = clamp(1.0 - groundN.y, 0.0, 1.0);
    if (pompeii) {
      // Dry, beaten volcanic earth between the paving and the buildings. Leave the far slopes green.
      float dust = smoothstep(.05, .95, n * .30 + tMid.g * .70);
      bool lifelike = pompeiiDetailed();
      vec3 soil = lifelike ? mix(vec3(.42,.37,.30), vec3(.59,.53,.44), dust) : mix(vec3(.52,.43,.33), vec3(.70,.61,.49), dust);
      float verge = (1.0 - smoothstep(0.04, 0.28, slope)) * sharp(lifelike ? .42 : .21, px);
      c = mix(c, soil, verge * .90);
      float flatMottle = (1. - close) * (.14 * mottle - .04 * smoothstep(.42, .72, tBroad.g));
      float gritShadow = .05 * grit + .014 * (tMid.r - .5) + .80 * lowSun * aggregate;
      if (lifelike) c = sarnoFields(c, p, px, tBroad.g, slope);
      vec3 plainCol = c * (1. + flatMottle + (.07 * mottle + gritShadow) * close);
      if (lifelike) plainCol *= 1. - .30 * verge * cartRuts(p, px) * sharp(.12, px);
      if (lifelike && px < .05) {
        // Dust and grit, down to single grains underfoot.
        plainCol *= 1. + verge * (.26 * (texture(ancientTile, p * 3.3).r - .5) * sharp(.05, px) + .22 * (texture(ancientTile, p * 11.7).g - .5) * sharp(.016, px));
        // Small stones, thicker in some places, and gravel that shows from a few steps away.
        float lie = .62 + .3 * smoothstep(.40, .62, tMid.g);
        vec4 small = looseStones(p + 7.3, .052, lie, plainCol);
        plainCol = mix(plainCol, small.rgb, verge * sharp(.012, px));
        vec4 big = looseStones(p, .19, lie + .1, plainCol);
        plainCol = mix(plainCol, big.rgb, verge * sharp(.045, px));
      }
      if (slope < .06) return plainCol;
      float strata = sin(world.y * 6.4 + tMid.g * 4.2) * 0.5 + 0.5;
      vec3 rockCol = c * vec3(0.96, 0.97, 0.99) * (0.86 + 0.22 * strata + 0.18 * grit * close) * (0.92 + 0.16 * mottle);
      return mix(plainCol, rockCol, smoothstep(.06, .18, slope));
    }
    float rockMask = smoothstep(0.06, 0.28, slope);
    float strata = sin(world.y * (isRome ? 5.2 : 6.4) + tMid.g * 4.2) * 0.5 + 0.5;
    float rockGrain = (0.86 + 0.22 * strata + 0.18 * grit * close) * (0.92 + 0.16 * mottle);
    float earthGrain = 0.92 + 0.16 * mottle + 0.14 * grit * close;
    vec3 soilTint = isRome ? vec3(0.98, 0.95, 0.90) : vec3(1.02, 0.99, 0.93);
    vec3 rockTint = isRome ? vec3(0.92, 0.87, 0.80) : vec3(0.96, 0.97, 0.99);
    return c * mix(soilTint * earthGrain, rockTint * rockGrain, rockMask);
  }

  // Code 2 & 4: Mediterranean sanctuary grass, gardens and olive/plane tree shade.
  if (code > 1.5 && code < 2.5) {
    if (pompeiiDetailed()) c = sarnoFields(c, p, px, tBroad.g, clamp(1. - groundN.y, 0., 1.));
    float dryPatch = smoothstep(0.42, 0.72, tBroad.g + 0.22 * (tMid.g - 0.5));
    vec3 dryDust = isRome ? vec3(0.56, 0.50, 0.38) : vec3(0.68, 0.61, 0.47);
    vec3 col = mix(c, dryDust, dryPatch * (isRome ? 0.22 : 0.34));
    return col * (0.88 + 0.18 * mottle + 0.14 * grit * close);
  }
  if (code > 3.5 && code < 4.5) {
    return c * (0.84 + 0.20 * mottle + 0.16 * grit * close);
  }

  // Code 5: Packed earth & crushed limestone gravel (Athens Panathenaic Way & Agora; Rome unpaved lanes/sand).
  if (code > 4.5 && code < 5.5) {
    // Multi-scale crushed limestone pebbles + organic worn-earth compaction (no periodic striping across plazas).
    float pebble = texture(ancientTile, p * 2.15).r - 0.5;
    float packed = smoothstep(0.34, 0.72, tBroad.g * 0.68 + tMid.g * 0.32);
    // Occasional tiny terracotta potsherd (ostraka) & pale limestone chip flecks in Classical Athens.
    float sherdMask = isRome ? 0.0 : smoothstep(0.84, 0.95, texture(ancientTile, p * 1.65 + vec2(0.31, 0.17)).r) * sharp(0.09, px);
    float chipMask = smoothstep(0.82, 0.94, texture(ancientTile, p * 2.45 + vec2(0.19, 0.61)).r) * sharp(0.08, px);
    vec3 base = c * (0.91 + 0.14 * mottle + 0.15 * grit * close + 0.18 * pebble * sharp(0.10, px));
    // Worn compacted patches read slightly brighter from crushed limestone dust; looser gravel margins slightly darker.
    base = mix(base * 0.95, base * (isRome ? 1.03 : 1.05) + vec3(0.010, 0.008, 0.004), packed * 0.52);
    base = mix(base, vec3(0.86, 0.82, 0.74), chipMask * 0.22);
    base = mix(base, vec3(0.64, 0.42, 0.30), sherdMask * 0.36);
    return base;
  }

  // Code 18: Roman polygonal volcanic basalt (selce / basoli) paving.
  if (code > 17.5 && code < 18.5) {
    vec4 b = ancientBasoli(p, pompeii ? 0.245 : 0.30);
    if (pompeii) c = mix(c, vec3(.47,.44,.40) * (1. + aggregate), .55);
    float tone = pompeii ? lavaHash(b.xy + 13.) : hash(b.xy + 13.0);
    float tint = pompeii ? lavaHash(b.xy * 1.9 + 31.) : hash(b.xy * 1.9 + 31.0);
    float sStone = sharp(0.34, px);
    float sJoint = sharp(0.26, px);
    // Volcanic leucitite: warm dusty grey-brown Vesuvian lava in Pompeii; varied leucitite in Rome.
    vec3 stoneTint = pompeii
      ? mix(vec3(0.86, 0.83, 0.78), vec3(1.14, 1.07, 0.96), tint * sStone)
      : mix(vec3(0.88, 0.92, 1.03), vec3(1.06, 1.00, 0.92), tint * sStone);
    // Worn slightly-domed stone crowns catch subtle daylight; longitudinal traffic bands polish crowns darker.
    // Pompeii has actual pairs of ruts following the carriageway mesh.
    float rut = pompeii ? 0.0 : smoothstep(0.42, 0.84, sin(u.y * 2.6 + tBroad.g * 1.8) * 0.5 + 0.5);
    float crown = mix(0.83, 1.13, b.w) * (1.0 - 0.08 * rut * sStone);
    float pit = pompeii ? smoothstep(0.65, 0.86, tNear.r + 0.22 * (tMid.g - 0.5)) * close : 0.0;
    float toneSpread = pompeii ? (0.68 + 0.48 * tone * sStone) : (0.72 + 0.42 * tone * sStone);
    vec3 stone = c * stoneTint * (toneSpread + 0.14 * mottle + 0.16 * grit * close - 0.14 * pit) * crown;
    if (abs(wheelOffset) < 1.0) {
      // Organic cart-abraded wheel grooves worn unevenly into basalt crowns (never painted stripes).
      float x = abs(wheelOffset) - .5 + .064 * mottle + .018 * (tNear.g - .5);
      float w = .074 + .034 * (tMid.g - .5);
      float trough = 1. - smoothstep(w * .28, w, abs(x));
      float lip = 1. - smoothstep(.008, .034, abs(abs(x) - w * .85));
      float wear = (.40 + .60 * b.w) * (.55 + .45 * tone) * sharp(.14, px);
      stone *= 1.0 - .23 * trough * wear;
      stone = mix(stone, stone * 1.10 + vec3(.026, .023, .019), lip * wear * .42);
    }
    // Deep recessed joints packed with warm sandy pozzolana dust.
    float groove = joint(b.z, pompeii ? 0.011 : 0.019, px) * sJoint;
    float bevel = joint(b.z, pompeii ? 0.026 : 0.039, px) * sJoint;
    stone *= 1.0 - 0.26 * (bevel - groove);
    vec3 dustJoint = vec3(0.58, 0.53, 0.45) * (0.90 + 0.20 * tNear.g);
    if (pompeii) {
      // Abraded volcanic shoulders drop into dusty grey-tan pozzolana grit between blocks.
      vec3 shoulder = stone + vec3(.055,.051,.045) * (bevel - groove);
      return mix(shoulder, vec3(.30,.27,.23) + .12 * tNear.g, groove * .86);
    }
    return mix(stone, dustJoint, groove * .84);
  }

  // Code 19: Monumental Roman travertine (lapis Tiburtinus) & Greek stone ashlar plaza flagstones.
  if (code > 18.5 && code < 19.5) {
    vec3 b = bond(u, 0.38, 1.62);
    float tone = hash(b.xy + 29.0);
    float warm = hash(b.xy * 1.7 + 11.0);
    float sSlab = sharp(0.42, px);
    float sJoint = sharp(0.34, px);
    // Travertine sedimentary banding stretched along each slab's length + subtle porous pitting.
    float vein = texture(ancientTile, vec2(u.x * 0.32 + tone * 0.7, u.y * 1.45)).g - 0.5;
    float pore = (tNear.r - 0.5) * close;
    vec3 slabTint = mix(vec3(0.95, 0.94, 0.92), vec3(1.05, 1.02, 0.96), warm * sSlab);
    vec3 stone = c * slabTint * (0.87 + 0.18 * tone * sSlab + 0.10 * vein * close + 0.09 * mottle + 0.09 * pore);
    if (pompeii) {
      stone = c * (.92 + .13 * lavaHash(b.xy + 29.) * sSlab + .085 * vein * close
        + .062 * mottle + .030 * pore - .10 * smoothstep(.29,.46,pore));
    }
    float seam = joint(b.z, pompeii ? 0.006 : 0.011, px) * sJoint;
    float lip = (joint(b.z, 0.022, px) - seam) * sJoint;
    stone *= 1.0 + 0.05 * lip;
    vec3 mortar = c * 0.62 + vec3(0.08, 0.07, 0.05);
    return mix(stone, mortar, seam * 0.72);
  }

  // Code 11, 12, 14: Travertine / Attic limestone kerbs (crepidines), coping and sidewalk flagstones.
  if ((code > 10.5 && code < 12.5) || (code > 13.5 && code < 14.5)) {
    bool isKerb = code < 12.5;
    if (pompeii && !isKerb) {
      // Tuff aggregate with patches of cocciopesto. Fragments of fired clay sit in a lime matrix.
      float clay = smoothstep(0.32, 0.69, tBroad.g + 0.24 * mottle);
      float chip = smoothstep(0.68, 0.91, tMid.r + 0.14 * grit) * sharp(0.09, px);
      vec3 walk = c * mix(vec3(0.91, 0.90, 0.89), vec3(1.02, .83, .74), clay);
      vec3 fleck = mix(vec3(0.88, 0.81, 0.69), vec3(0.61, 0.28, 0.17), clay);
      return mix(walk * (0.98 + 0.14 * mottle), fleck, chip * 0.85);
    }
    float cell = isKerb ? 0.38 : 0.28;
    vec3 b = isKerb
      ? vec3(floor(u.x / cell), 0.0, min(fract(u.x / cell), 1.0 - fract(u.x / cell)) * cell)
      : bond(u, cell, 1.38);
    float tone = hash(b.xy + 5.0);
    float sVis = sharp(cell * 1.1, px);
    float seam = joint(b.z, isKerb ? 0.008 : 0.009, px) * sVis;
    float lip = (joint(b.z, isKerb ? 0.018 : 0.019, px) - seam) * sVis;
    vec3 stone = c * (0.88 + 0.16 * tone * sVis + 0.10 * mottle + 0.11 * grit * close);
    stone *= 1.0 + 0.06 * lip;
    return stone * (1.0 - 0.44 * seam);
  }

  return c * (0.93 + 0.10 * mottle + 0.08 * grit * close);
}
`;
