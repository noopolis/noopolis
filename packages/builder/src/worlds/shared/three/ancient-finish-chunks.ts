import { ancientFinishId as id } from "../layout/index.ts";
import { ancientStoneChunk } from "./ancient-ground-chunks.ts";

// Both the model and street-wall programs project into the same physical units. Pass a face-local
// coordinate on facades, dominant world plane on solids. Everything below uses the existing mip chain.
export const ancientFinishChunk = `
${ancientStoneChunk}
vec3 ancientRubble(vec2 p, vec2 warp, float seed, bool net, float fp) {
  vec2 cell;
  float edge, scale, dome = .7;
  if (net) {
    scale = .046;
    // Periodic 3-course Roman brick levelling bands across large reticulate walls (every ~1.63 m).
    float bandY = mod(p.y + seed * .19, .68);
    if (bandY < .096) {
      float row = floor(bandY / .032);
      vec2 bq = vec2(p.x / .145 + .5 * mod(row, 2.), bandY / .032);
      vec2 bf = fract(bq);
      float be = min(min(bf.x, 1. - bf.x) * .145, min(bf.y, 1. - bf.y) * .032);
      float bJoint = 1. - smoothstep(.002, .006 + fp * .45, be);
      float bh = hash(vec2(floor(bq.x) + seed, row + floor(p.y / .68) * 7.));
      vec3 clay = mix(vec3(.68, .40, .30), vec3(.86, .62, .44), bh);
      vec3 course = mix(clay, vec3(.84, .78, .67), bJoint * .86);
      return mix(vec3(.74, .54, .42), course, 1. - smoothstep(.18, .75, fp / .036));
    }
    vec2 q = vec2(p.x + p.y, p.y - p.x) * (.707107 / scale) + warp * .13;
    cell = floor(q);
    vec2 e = .5 - abs(fract(q) - .5);
    edge = min(e.x, e.y) * scale;
    dome = smoothstep(0., scale * .24, edge);
  } else {
    scale = .098;
    // Organic warp breaks Voronoi polygons into hand-broken volcanic rubble cobbles.
    vec4 stone = ancientBasoli(p * vec2(.92, 1.15) + warp * .026, scale);
    cell = stone.xy;
    edge = stone.z;
    dome = stone.w;
  }
  float h1 = hash(cell + seed);
  float h2 = hash(cell * 1.73 + seed + 19.4);
  float mortarW = net ? .0052 : .0085;
  float joint = 1. - smoothstep(.0012, mortarW + fp * .45, edge);
  float rim = (1. - smoothstep(mortarW, mortarW * 2.2 + fp * .5, edge)) * (1. - joint);
  // Warm Campanian tuff, Sarno limestone and grey-brown lava rubble (never cold charcoal).
  vec3 tuff = mix(vec3(.49, .45, .40), vec3(.77, .69, .55), h1);
  tuff = mix(tuff, vec3(.86, .72, .47), smoothstep(.58, .90, h2) * (net ? .55 : .62));
  if (!net) tuff = mix(tuff, vec3(.84, .79, .69), smoothstep(.78, .96, h1) * .45);
  tuff *= (.88 + .20 * dome - .16 * rim);
  vec3 mortar = vec3(.82, .76, .65) * (.94 + .12 * warp.x);
  vec3 stone = mix(tuff, mortar, joint * .88);
  vec3 avg = net ? vec3(.69, .63, .53) : vec3(.68, .62, .52);
  return mix(avg, stone, 1. - smoothstep(.24, .92, fp / scale));
}

vec3 faceFinish(vec3 paint, float kind, vec2 p, float fp) {
  if (kind == ${id.brownTuff}.) {
    // Squared blocks of a brownish tuff, close to the grey one, in the detailed look; golden stone in the others.
    kind = pompeiiDetailed() ? ${id.greyTuff}. : ${id.yellowTuff}.;
    if (pompeiiDetailed()) paint *= vec3(.855,.938,1.148);
  }
  if (fp > .38) return paint;
  vec4 a = texture(ancientTile, p * .41 + vec2(.32,.68));
  vec4 b = texture(ancientTile, p * 1.12 + vec2(.72,.15));
  float broad = texture(ancientTile, p * .15 + vec2(.19,.41)).g - .5;
  float tooth = (a.r - .5) * .085 + (b.r - .5) * .12;
  float wash = (a.g - .5) * .21 + (b.g - .5) * .11;
  float grain = 1. + wash + tooth;
  float fine = 1. - smoothstep(.016,.075,fp);
  if (kind == ${id.cocciopesto}.) {
    float chip = smoothstep(.67,.81,b.r + .22 * (a.g - .5));
    return mix(paint * grain, mix(vec3(.58,.29,.17),vec3(.90,.82,.70),step(.51,a.r)), chip * fine);
  }
  if (kind == ${id.tesserae}.) {
    // Centimetre cubes. Let the individual stones disappear below one pixel.
    vec2 grid = p / .0048 + (a.rg - .5) * .22;
    vec2 edge = abs(fract(grid) - .5);
    float joint = smoothstep(.36,.49,max(edge.x,edge.y));
    float light = .89 + .22 * hash(floor(grid)) - .19 * joint;
    return paint * grain * mix(1.,light,1. - smoothstep(.0012,.0048,fp));
  }
  if (kind == ${id.sectile}.) {
    // Reconstructed lozenges of coloured and pale marble in a fine lime bed.
    vec2 q = vec2(p.x + p.y*.68, p.x - p.y*.68) / .16;
    vec2 e = .5 - abs(fract(q) - .5);
    float joint = 1. - smoothstep(.003,.018 + fp*3.,min(e.x,e.y));
    float cell = mod(floor(q.x) + 2. * floor(q.y),3.);
    vec3 inlay = cell < .5 ? vec3(.38,.47,.39) : cell < 1.5 ? vec3(.69,.39,.29) : paint;
    float vein = 1. - smoothstep(0.,.047,abs(a.g + .13 * b.g - .57));
    vec3 stone = mix(inlay,vec3(.94,.88,.79),vein * .47 * fine) * (1. - .31 * joint);
    return mix(vec3(.67,.58,.48),stone,1. - smoothstep(.03,.13,fp)) * grain;
  }
  if (kind == ${id.incertum}. || kind == ${id.reticulatum}.) {
    vec3 base = max(paint, vec3(.48,.43,.37));
    return base * ancientRubble(p, b.rg - .5, 0., kind == ${id.reticulatum}., fp) / vec3(.68,.62,.52) * (.94 + .14 * (a.g - .5) + tooth);
  }
  if (kind == ${id.latericium}.) {
    // Multi-scale Roman opus latericium: flat kiln-varied facing bricks, pale lime-pozzolana mortar,
    // periodic bipedales bonding courses and broad masonry lifts legible at street distance.
    float rowH = .030, brickW = .15;
    float row = floor(p.y / rowH);
    vec2 bq = vec2(p.x / brickW + .5 * mod(row, 2.) + (a.g - .5) * .04, p.y / rowH);
    vec2 bf = fract(bq);
    float bId = hash(vec2(floor(bq.x), row));
    float bWarm = hash(vec2(floor(bq.x) * 1.7 + 13., row * 2.3 + 5.));
    float mortarH = 1. - smoothstep(.11, .22 + fp * 9., min(bf.y, 1. - bf.y));
    float mortarV = 1. - smoothstep(.022, .055 + fp * 2.5, min(bf.x, 1. - bf.x));
    float mortar = clamp(max(mortarH, mortarV * .82), 0., 1.);
    vec3 brickTint = mix(vec3(.78,.68,.60), vec3(1.22,1.08,.85), bWarm);
    vec3 clay = paint * brickTint * (.86 + .28 * bId + .6 * tooth);
    vec3 lime = vec3(.83,.76,.64) * (.95 + .10 * (a.g - .5));
    float nearBrick = 1. - smoothstep(.012, .052, fp);
    vec3 coursed = mix(clay, lime, mortar * .80);
    // Bipedales bonding course every ~1.4 m + broad kiln-batch masonry lifts that survive mip distance.
    float biped = 1. - smoothstep(.008, .026 + fp * .6, abs(fract(p.y / .58) - .5) * .58);
    float lift = sin(p.y * 5.2 + broad * 3.2) * .5 + .5;
    float batch = texture(ancientTile, vec2(p.x * .16, p.y * .44)).g - .5;
    vec3 wallFar = paint * (.87 + .16 * lift + .22 * batch + .16 * broad + tooth);
    wallFar = mix(wallFar, lime * .94, biped * .46);
    vec3 brickWall = mix(wallFar, mix(coursed, lime, biped * .42) * (.94 + .12 * batch + .10 * broad), nearBrick);
    return brickWall;
  }
  if (kind == ${id.plaster}.) {
    // Hand-troweled lime intonaco with broad limewash clouds, trowel drag and fine pozzolana tooth.
    float trowel = texture(ancientTile, vec2(p.x * .26 + a.g * .16, p.y * .64)).g - .5;
    float chalk = smoothstep(.70, .89, a.r + .24 * (b.g - .5));
    vec3 coat = paint * (1. + .24 * broad + .18 * trowel + .15 * wash + 1.15 * tooth);
    return mix(coat, coat * 1.10 + vec3(.035, .030, .022), chalk * .36 * fine);
  }
  if (kind == ${id.terracotta}.) return paint * (grain + .08 * (b.b - .5));
  if (kind == ${id.timber}.) {
    vec2 uv = vec2(p.x * 2.8, p.y * .21);
    float curl = texture(ancientTile, uv).g + .18 * a.g;
    float fibre = sin(uv.x * 50. + curl * 13. + .8 * b.g);
    return paint * (.84 + .32 * curl + .16 * fibre * fine + wash + .67 * tooth);
  }
  if (kind == ${id.bronze}.) {
    float patina = smoothstep(.58,.77,a.g + (b.r - .5) * .34);
    return mix(paint * (grain + .44 * smoothstep(.55,.74,b.g)), vec3(.22,.38,.31), patina * .86);
  }
  if (kind == ${id.whiteMarble}. || kind == ${id.colouredMarble}. || kind == ${id.marbledStucco}.) {
    // Mineral bands and hairline veins share a fold, broken by crystal inclusions.
    vec2 q = vec2(.36*p.x + .21*p.y, .95*p.y - .59*p.x);
    float fold = texture(ancientTile, q * .39).g;
    float band = q.y + fold * .66 + (b.g - .5) * .070 + (a.r - .5) * .025;
    float seam = abs(fract(band * 2.4) - .5);
    float vein = (1. - smoothstep(.0,.032 + fp,seam)) * smoothstep(.22,.54,a.g) * fine;
    float cloud = smoothstep(.24,.68,texture(ancientTile,vec2(q.x,band * 1.8)).g);
    if (kind == ${id.whiteMarble}.) {
      vec2 sp = p / vec2(.62, .42);
      vec2 se = (.5 - abs(fract(sp) - .5)) * vec2(.62, .42);
      float sJoint = (1. - smoothstep(.0015, .005 + .45 * fp, min(se.x, se.y))) * (1. - smoothstep(.03, .11, fp));
      return paint * vec3(1.04, 1.02, .98) * (1.02 - .12 * cloud - .25 * vein + .38 * tooth + .28 * wash) * (1. - .11 * sJoint);
    }
    if (kind == ${id.colouredMarble}.) {
      // Roman polychrome veneer slabs (giallo antico, pavonazzetto, africano/porphyry, cipollino).
      vec2 slab = vec2(.56, .38);
      vec2 sp = p / slab;
      sp.x += .5 * mod(floor(sp.y), 2.);
      vec2 sc = floor(sp);
      vec2 se = (.5 - abs(fract(sp) - .5)) * slab;
      float sJoint = (1. - smoothstep(.002, .0065 + .45 * fp, min(se.x, se.y))) * (1. - smoothstep(.035, .14, fp));
      float kindIdx = mod(sc.x + 2. * sc.y, 4.);
      vec3 mCol;
      if (kindIdx < .5) mCol = mix(vec3(.74, .52, .25), vec3(.92, .77, .46), cloud);
      else if (kindIdx < 1.5) mCol = mix(vec3(.88, .83, .75), vec3(.46, .27, .33), vein * .85 + (1. - cloud) * .18);
      else if (kindIdx < 2.5) mCol = mix(vec3(.50, .23, .21), vec3(.75, .42, .32), cloud);
      else mCol = mix(vec3(.44, .53, .45), vec3(.74, .78, .67), cloud);
      vec3 veined = mix(mCol, vec3(.93, .88, .79), vein * .68);
      return veined * (.96 + .10 * hash(sc) + .26 * tooth + .22 * wash) * (1. - .24 * sJoint);
    }
    vec3 breccia = mix(paint * vec3(.56,.30,.24), paint * vec3(.91,.70,.53), cloud);
    return mix(paint, breccia, .62) * grain;
  }
  // Dressed stone: warm Campanian grey Nocera tuff, golden yellow tuff (opus vittatum),
  // honey-cream Sarno limestone/travertine and pitted volcanic basalt.
  bool isYellow = kind == ${id.yellowTuff}.;
  vec2 block = isYellow ? vec2(.26, .125) : vec2(.44, .21);
  vec2 q = p / block;
  q.x += .5 * mod(floor(q.y), 2.);
  vec2 e = (.5 - abs(fract(q) - .5)) * block;
  float jointVis = 1. - smoothstep(.022, .11, fp);
  float jH = (1. - smoothstep(.0015, .0055 + .48 * fp, e.y)) * jointVis;
  float jV = (1. - smoothstep(.0015, .0055 + .48 * fp, e.x)) * jointVis;
  bool softV = kind == ${id.sarno}. || kind == ${id.limestone}.;
  float joint = max(jH, jV * (softV ? .42 : .92));
  float bh = hash(floor(q));
  float tint = .88 + .24 * bh;
  float pore = smoothstep(.69, .86, b.r + .25 * (a.g - .5));
  float speck = smoothstep(.74, .90, a.r + .20 * (b.g - .5));
  float bed = texture(ancientTile, p * vec2(.29, 2.1)).g - .5;
  float jDark = .26;
  if (kind == ${id.sarno}.) {
    paint *= vec3(1.10, 1.05, .95);
    grain += .28 * bed - .20 * pore + .12 * broad;
    jDark = .16;
  }
  if (kind == ${id.limestone}.) {
    paint *= vec3(1.06, 1.03, .96);
    grain += .22 * bed - .10 * pore + .10 * broad;
    jDark = .15;
  }
  if (kind == ${id.greyTuff}.) {
    // Warm Campanian grey-brown Nocera tuff (never cold slate blue).
    paint *= mix(vec3(1.07, 1.00, .89), vec3(1.18, 1.10, .97), bh);
    grain += .18 * (a.r - .5) + .12 * broad - .24 * pore + .14 * speck;
    jDark = .22;
  }
  if (isYellow) {
    // Warm golden-ochre Campanian yellow tuff in coarse opus vittatum courses.
    paint = max(paint, vec3(.58, .50, .38)) * mix(vec3(1.24, 1.05, .72), vec3(1.40, 1.21, .84), bh);
    grain += .22 * (a.r - .5) + .14 * broad - .28 * pore + .12 * speck;
    vec3 stone = paint * grain * tint;
    return mix(stone, vec3(.83, .76, .63) * (.95 + .10 * wash), joint * .82);
  }
  if (kind == ${id.basalt}.) {
    paint *= vec3(1.10, 1.05, .98);
    grain += .28 * (b.r - .5) + .26 * pore;
  }
  return paint * grain * tint * (1. - jDark * joint);
}
`;
