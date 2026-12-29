// The walls of Rome in the Detailed look: worn lime plaster with a painted dado, rain runs and fallen patches that show
// the masonry under it, muted brick facing, tufa blocks, and the walls round gardens and yards. The openings give long
// blank street walls shops, doors and high slits. Every other city and look draws as before.
import { ancientFinishId as id } from "../layout/index.ts";
import { FINISH_OFFSET } from "./ancient-ink.ts";

/** Whether a tag names a garden wall, and which: 0 plaster, 1 tufa, 2 brick, 3 the coping on top. */
export const GARDEN_TAG = FINISH_OFFSET + id.gardenPlaster;

export const romeMasonryChunk = `
vec2 romeSlope=vec2(0.);
// How far along an upright face a point lies: read on the nearer axis, as the named finishes do. The slope comes from
// derivatives and shivers from pixel to pixel; times a place far from the middle of the map it would shake the masonry apart.
float romeAcross(vec3 p, vec3 N) { return abs(N.z) > abs(N.x) * 1.07 ? p.x : p.z; }
// Rain runs under the eaves and damp that rises from the ground, over any kind of wall.
vec3 romeWeather(vec3 c, vec2 p, float seed, float top, float fp) {
  float run = texture(ancientTile, vec2(p.x * .71 + seed * .37, p.y * .031)).g * .65 + texture(ancientTile, vec2(p.x * 2.6, p.y * .07 + seed * .11)).g * .35;
  float drop = max(top - p.y, 0.), streak = smoothstep(.50, .68, run) * (1. - smoothstep(.15, 2.6, drop));
  c *= 1. - .30 * streak;
  float wet = texture(ancientTile, vec2(p.x * .24 + seed * .19, .3)).g;
  float foot = 1. - smoothstep(.0, .10 + .62 * wet * wet, p.y);
  c = mix(c, c * vec3(.63, .60, .54), foot * .75);
  // Dust splashed up from the street.
  return mix(c, vec3(.60, .53, .43), .30 * (1. - smoothstep(.0, .13, p.y)));
}
// Kiln red is quieter on a weathered wall than in the palette.
vec3 romeClay(vec3 paint) { return mix(paint, dot(paint, vec3(.299, .587, .114)) * vec3(1.17, .98, .82), .42); }
// Old tufa in the open air turns from yellow to a greyish brown.
vec3 romeDry(vec3 c) { return mix(c, dot(c, vec3(.299, .587, .114)) * vec3(1.10, 1., .84), .6); }
vec3 romeBrick(vec3 paint, vec2 p, float seed, float fp) {
  vec3 clay = romeClay(paint);
  float band = mod(p.y, .42);
  // Every fourth brick wall has bands of small tufa blocks (opus vittatum mixtum).
  if (hash(vec2(seed + 7., 19.)) < .26 && band > .25 && fp < .09) {
    vec2 q = vec2(p.x / .11 + .5 * step(.335, band), (band - .25) / .085), f = fract(q);
    float e = min(min(f.x, 1. - f.x) * .11, min(f.y, 1. - f.y) * .085);
    float seen = 1. - smoothstep(.03, .09, fp);
    vec3 tufa = vec3(.66, .59, .47) * (.84 + .30 * hash(floor(q) + floor(p.y / .42) * 7.));
    return mix(clay, mix(tufa, vec3(.72, .66, .55), (1. - smoothstep(.002, .008 + fp * .4, e)) * .7), seen);
  }
  romeSlope += vec2(0., (fract(p.y / .030) - .5) * .30) * (1. - smoothstep(.006, .02, fp));
  return faceFinish(clay, ${id.latericium}., p, fp);
}
vec3 romePlaster(vec3 paint, vec2 p, float seed, float age, bool bricks, float dado, vec3 dadoPaint, float fp) {
  vec2 o = fract(seed * vec2(.31, .53));
  vec4 a = texture(ancientTile, p * .34 + o), b = texture(ancientTile, p * 1.21 + o);
  float broad = texture(ancientTile, p * .083 + o.yx).g - .5, trowel = texture(ancientTile, vec2(p.x * .22 + o.y, p.y * .71)).g - .5;
  vec3 coat = mix(paint, vec3(.86, .80, .68) * max(max(paint.r, paint.g), paint.b) * 1.06, clamp(.32 + 1.3 * broad, 0., .75));
  float line = smoothstep(.004 + fp * .5, .0, abs(p.y - dado - .02) - .008);
  float painted = 1. - smoothstep(dado - fp, dado + fp, p.y + (b.g - .5) * .01);
  // The dado is rubbed pale where shoulders and carts pass.
  coat = mix(coat, dadoPaint, max(painted, line * .7) * (1. - .55 * smoothstep(.50, .72, a.g)) * step(.01, dado));
  coat *= 1. + .34 * broad + .20 * trowel + .15 * (a.g - .5) + .12 * (b.r - .5) * (1. - smoothstep(.02, .09, fp));
  // Plaster falls first at the foot and in broad patches. A lip of shadow shows how thick it was.
  float loss = texture(ancientTile, p * .13 + o.yx).g * .58 + texture(ancientTile, p * .34 + o, 1.5).g * .32 + texture(ancientTile, p * 1.21 + o, 2.).g * .10 + .13 * (1. - smoothstep(.0, .75, p.y));
  float edge = loss - (.70 - .13 * age), bare = smoothstep(.0, .010 + fp * .15, edge);
  if (bare <= 0. || fp > .3) return coat;
  vec3 under = bricks ? faceFinish(vec3(.62, .45, .34), ${id.latericium}., p, fp) : ancientRubble(p, b.rg - .5, seed, seed * .5 == floor(seed * .5), fp) * .86;
  float lip = 1. - smoothstep(.0, .035, edge);
  romeSlope += vec2(0., .5 * lip * bare);
  return mix(coat, under * (1. - .34 * lip), bare);
}
`;

// A street wall by its palette: brick, plaster or stone.
export const romeWallChunk = `${romeMasonryChunk}
vec3 romeWall(vec3 paint, vec2 p, vec2 foot, float seed, float style, float top, mat3 frame, inout vec3 N) {
  float fp = max(foot.x, foot.y);
  // The substructure under a house on a slope comes without a place on its wall: big tufa blocks, brick or net work.
  bool under = style < .5 && dot(abs(p), vec2(1.)) < 1e-5;
  if (under) { p = vec2(romeAcross(point, frame[2]), point.y); fp = length(fwidth(p)); }
  float near = 1. - smoothstep(.10, .34, fp);
  if (near <= .001) return paint;
  if (finishKind > .5) return mix(paint, faceFinish(paint, finishKind, p, fp), near);
  float luma = dot(paint, vec3(.299, .587, .114)), sat = max(paint.r, max(paint.g, paint.b)) - min(paint.r, min(paint.g, paint.b));
  float pick = rand(seed, 5., 13.), age = rand(seed, 8., 29.);
  vec3 red = vec3(.52, .23, .16) * (.7 + .5 * luma), wall;
  if (under) {
    float light = .55 + .5 * luma, stain = texture(ancientTile, vec2(p.x * .5, p.y * .06)).g, patchy = texture(ancientTile, p * .1).g;
    wall = pick < .5 ? romeDry(faceFinish(vec3(.56, .49, .38), ${id.yellowTuff}., p * .55, fp * .55)) * .86 : pick < .8 ? romeBrick(vec3(.72, .47, .35), p, seed, fp) : ancientRubble(p, texture(ancientTile, p).rg - .5, seed, true, fp) * .9;
    N = normalize(frame * vec3(romeSlope * near, 1.));
    return mix(paint, wall * light * (.80 + .36 * patchy) * (1. - .34 * smoothstep(.48, .66, stain)), near);
  }
  if (paint.r - paint.g > .17 * (luma + .35) && style < 3.5) {
    // Brick insulae: bare facing, or plastered up to the first floor.
    float skirt = pick < .46 ? 1.49 : 0.;
    wall = p.y < skirt ? romePlaster(vec3(.80, .71, .56) * (.62 + .55 * luma), p, seed, age, true, .52, red, fp) : romeBrick(paint, p, seed, fp);
  } else if (style > 3.5 || (sat < .11 && luma > .58 && pick < .5)) {
    vec2 q = vec2(p.x / .46 + .5 * mod(floor(p.y / .24), 2.), p.y / .24), f = fract(q);
    float e = min(min(f.x, 1. - f.x) * .46, min(f.y, 1. - f.y) * .24), tone = rand(seed, floor(q.x) + 9., floor(q.y));
    float seen = 1. - smoothstep(.03, .12, fp), bed = texture(ancientTile, vec2(p.x * .30 + tone, p.y * 1.6)).g - .5;
    wall = paint * vec3(.97, .93, .85) * (.86 + .20 * mix(.5, tone, seen) + .22 * bed + .12 * (texture(ancientTile, p * 1.3).r - .5));
    wall *= 1. - .34 * (1. - smoothstep(.003, .010 + fp * .4, e)) * seen;
  } else {
    float dado = style < 3.5 && pick < .72 ? .46 + .22 * rand(seed, 2., 9.) : 0.;
    wall = romePlaster(paint, p, seed, age, rand(seed, 4., 7.) < .5, dado, rand(seed, 6., 17.) < .68 ? red : vec3(.64, .47, .22) * (.7 + .5 * luma), fp);
  }
  wall = romeWeather(wall, p, seed, top, fp);
  N = normalize(frame * vec3(romeSlope * near, 1.));
  return mix(paint, wall, near);
}
`;

// For the models and the low walls of the tiles: only what is brick red and upright, and the tagged garden walls.
export const romeModelChunk = `uniform float closeLook;${romeMasonryChunk}
vec3 romeModel(vec3 c, vec3 p, vec3 N) {
  float fp = length(fwidth(p)), luma = dot(c, vec3(.299, .587, .114));
  if (abs(N.y) > .3 || fp > .34 || luma < .30 || c.r < c.g * 1.24 || c.r < c.b * 1.5) return ancientModelSurface(c, p, N);
  vec2 uv = vec2(romeAcross(p, N), p.y);
  return mix(c, romeBrick(c, uv, floor(dot(abs(N.xz), vec2(9., 5.))), fp), 1. - smoothstep(.12, .34, fp));
}
// Marble and travertine that weathered in the open: ivory in the sun, and by night no brighter than the walls round them.
vec3 romeStone(vec3 c, vec3 paint, float kind, float night) {
  float marble = float(kind == ${id.whiteMarble}.), stone = marble + float(kind == ${id.limestone}.);
  vec3 worn = mix(c, paint * vec3(1.05, .98, .87), .40) * mix(mix(1.20, 1.40, marble), .80, night);
  return mix(c, worn, min(stone, 1.));
}
vec3 romeGarden(vec3 c, vec3 p, vec3 N, float kind) {
  float fp = length(fwidth(p));
  if (kind > 2.5) {
    vec4 t = texture(ancientTile, p.xz * .8);
    return c * vec3(.80, .75, .66) * (.78 + .34 * t.g + .22 * t.r) * (1. - .30 * smoothstep(.52, .70, texture(ancientTile, p.xz * .31).g));
  }
  vec2 uv = vec2(romeAcross(p, N), p.y);
  float light = dot(c, vec3(.299, .587, .114)) * 1.92, broad = texture(ancientTile, uv * .11).g - .5;
  vec3 wall = kind < .5 ? romePlaster(vec3(.80, .69, .52), uv, 3., .92, false, 0., c, fp)
    : kind < 1.5 ? ancientRubble(uv, texture(ancientTile, uv).rg - .5, 5., false, fp) * .92
    : romeBrick(vec3(.70, .47, .35), uv, 11., fp);
  float run = texture(ancientTile, vec2(uv.x * .8, uv.y * .05)).g;
  return wall * light * (1. + .30 * broad) * (1. - .30 * smoothstep(.50, .68, run));
}
`;

// Long street walls of courtyard houses let their street rooms as shops and have a second door.
export const romeOpeningsChunk = `
    if(ancientMaterial<1.5&&style>2.5&&style<3.5){
      if(k<.5&&!door){
        float use=rand(seed,col,91.),trade=.42+.38*rand(seed,3.,77.);
        if(use<trade){taberna=true;lo=0.;hi=1.22;hw=min(.44,.38*bay);shutterClosed=rand(seed,col,31.)<.42;}
        else if(use>.84){lo=.94;hi=1.20;hw=min(.10,.14*bay);}
      }else if(k>.5&&lo>=hi&&rand(seed,col,k+61.)<.42){lo=.46;hi=.86;hw=min(.12,.16*bay);shutterOpen=rand(seed,col,k+63.)<.5;}
    }
`;

// Openings framed in the wall's own brick, in timber or in stone, and boards that weathered grey, brown or stained red.
export const romeTrimChunk = `
  if(classical&&ancientMaterial<1.5&&style<3.5){
    float frame=rand(seed,14.,3.),stain=rand(seed,15.,5.);
    vec3 made=frame<.42?vec3(.60,.40,.29):frame<.72?vec3(.37,.27,.19):vec3(.74,.68,.57);
    made*=.84+.32*texture(ancientTile,vec2(along*bay,up)*vec2(.9,1.3)).g;
    trim=sunShadeWith(made*shade,sunFace,shadowVis);
    vec3 board=stain<.4?vec3(.40,.33,.26):stain<.75?vec3(.33,.21,.13):stain<.9?vec3(.44,.19,.13):vec3(.27,.34,.29);
    float plank=fract(x*11.),grain=texture(ancientTile,vec2(x*3.1+seed,up*.22)).g;
    wood=sunShadeWith(board*(.74+.52*grain)*(1.-.35*(1.-smoothstep(.02,.02+wx*11.,min(plank,1.-plank)))*step(wx,.05))*shade,sunFace,shadowVis);
    if(door)glass=wood*(1.-.25*step(abs(y-.62),.02));
  }
`;
