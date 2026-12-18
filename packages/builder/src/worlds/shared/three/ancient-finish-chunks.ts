import { ancientFinishId as id } from "../layout/index.ts";
import { ancientStoneChunk } from "./ancient-ground-chunks.ts";

// Both the model and street-wall programs project into the same physical units. Pass a face-local
// coordinate on facades, dominant world plane on solids. Everything below uses the existing mip chain.
export const ancientFinishChunk = `
${ancientStoneChunk}
vec3 ancientRubble(vec2 p, vec2 warp, float seed, bool net, float fp) {
  vec2 cell;
  float edge, scale;
  if (net) {
    scale = .04;
    vec2 q = vec2(p.x + p.y, p.y - p.x) * (.707107 / scale) + warp * .11;
    cell = floor(q);
    vec2 e = .5 - abs(fract(q) - .5);
    edge = min(e.x, e.y) * scale;
  } else {
    scale = .107;
    vec4 stone = ancientBasoli(p * vec2(.88, 1.20), scale);
    cell = stone.xy;
    edge = stone.z;
  }
  float joint = 1. - smoothstep(.001, .005 + fp * .45, edge);
  vec3 tuff = mix(vec3(.39,.34,.30), vec3(.73,.65,.53), hash(cell + seed));
  vec3 stone = mix(tuff, vec3(.80,.74,.64), joint * .88);
  return mix(vec3(.59,.53,.45), stone, 1. - smoothstep(.17, .7, fp / scale));
}

vec3 faceFinish(vec3 paint, float kind, vec2 p, float fp) {
  if (fp > .25) return paint;
  vec4 a = texture(ancientTile, p * .41 + vec2(.32,.68));
  vec4 b = texture(ancientTile, p * 1.12 + vec2(.72,.15));
  float tooth = (a.r - .5) * .080 + (b.r - .5) * .116;
  float wash = (a.g - .5) * .21 + (b.g - .5) * .11;
  float grain = 1. + wash + tooth;
  float fine = 1. - smoothstep(.014,.06,fp);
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
    return paint * ancientRubble(p, b.rg - .5, 0., kind == ${id.reticulatum}., fp) / vec3(.59,.53,.45) * grain;
  }
  if (kind == ${id.latericium}.) {
    vec4 bed = texture(ancientTile, p / vec2(.52, .58));
    vec3 brick = paint * (.78 + .39 * bed.b + wash + tooth);
    return mix(brick, vec3(.80,.71,.58) * grain, bed.a * .84);
  }
  if (kind == ${id.plaster}.) return paint * grain;
  if (kind == ${id.terracotta}.) return paint * (grain + .07 * (b.b - .5));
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
    float vein = (1. - smoothstep(.0,.030 + fp,seam)) * smoothstep(.24,.54,a.g) * fine;
    float cloud = smoothstep(.25,.68,texture(ancientTile,vec2(q.x,band * 1.8)).g);
    if (kind == ${id.whiteMarble}.)
      return paint * (1.014 - .115 * cloud - .235 * vein + .37 * tooth + .29 * wash);
    vec3 breccia = mix(paint * vec3(.56,.30,.24), paint * vec3(.91,.70,.53), cloud);
    if (kind == ${id.marbledStucco}.) return mix(paint, breccia, .62) * grain;
    return mix(breccia, vec3(.93,.88,.79), vein) * (1. + .45 * tooth + .73 * wash);
  }
  // Dressed stone. Vesicles and inclusions are coarser in tuff than lava. Sarno limestone has voids
  // around plant remains. Pale fine limestone shows bedding instead.
  vec2 block = vec2(.41,.19);
  vec2 q = p / block;
  q.x += .5 * mod(floor(q.y),2.);
  vec2 e = (.5 - abs(fract(q) - .5)) * block;
  float joint = (1. - smoothstep(.001,.005 + .50*fp,min(e.x,e.y))) * (1. - smoothstep(.02,.095,fp));
  float tint = .91 + .18 * hash(floor(q));
  float pore = smoothstep(.69,.86,b.r + .25*(a.g - .5));
  float bed = texture(ancientTile, p * vec2(.29,2.1)).g - .5;
  if (kind == ${id.sarno}.) grain += .42 * bed - .47 * pore;
  if (kind == ${id.limestone}.) grain += .30 * bed - .12 * pore;
  if (kind == ${id.greyTuff}. || kind == ${id.yellowTuff}.) {
    paint *= kind == ${id.greyTuff}. ? vec3(.89,.94,1.04) : vec3(1.22,1.12,.91);
    grain += .19 * (a.r - .5) - .34 * pore;
  }
  if (kind == ${id.basalt}.) grain += .30 * (b.r - .5) + .34 * pore;
  return paint * grain * tint * (1. - .32 * joint);
}
`;
