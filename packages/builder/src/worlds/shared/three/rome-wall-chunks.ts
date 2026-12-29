// The walls of Rome in the Detailed look: worn lime plaster with a painted dado, rain runs and fallen patches that show
// the masonry under it, muted brick facing, tufa blocks, and the walls round gardens and yards. The openings give long
// blank street walls shops, doors and high slits. Every other city and look draws as before.
import { ancientFinishId as id } from "../layout/index.ts";
import { FINISH_OFFSET } from "./ancient-ink.ts";
import { COLOSSEUM_AXIS, COLOSSEUM_ROUND, vec } from "./rome-ground-chunks.ts";
import { romeRoofChunk } from "./rome-roof-chunks.ts";

/** Red and blue over green of the kerb stones of Rome, top and face, as the palette of its streets paints them. */
export const ROME_KERB_HUES = [[1.04545, .90909], [1.07527, .85484]] as const;
/** How much more red than green a roof's clay has at least. Sand, gilded bronze, timber and skin stay under it. */
export const CLAY_RED = 1.7;
/** The hues of the red linen over shops and over the seats of the Colosseum, which is as red as tiles are. Shaded
 * models round their colours to whole steps, so a cloth may be this far off. */
export const CLOTH_SLACK = .018;
/** The hues of the beams, rails and brackets of balconies and hoods (engines/street/three/ancient-props.ts). */
export const ROME_TIMBER_HUES = [[1.46667, .64], [1.53571, .60714]] as const;
export const ROME_CLOTH_HUES = [[2.06897, .72414], [1.96512, .69767]] as const;
const hueOf = (hues: readonly (readonly [number, number])[], slack: number): string => hues.map((hue) => `all(lessThan(abs(hue - vec2(${hue.map((v) => v.toFixed(5)).join(", ")})), vec2(${slack.toFixed(3)})))`).join(" || ");

/** Whether a tag names a garden wall, and which: 0 plaster, 1 tufa, 2 brick, 3 the coping on top. */
export const GARDEN_TAG = FINISH_OFFSET + id.gardenPlaster;

export const romeMasonryChunk = `
vec2 romeSlope=vec2(0.);
// 1 where the wall of a house shows its bricks.
float romeBare=0.;
bool romeOver=false;
// Whether a house shows brick, how its shops are framed (0 not, 1 timber, 2 travertine, 3 a beam alone), and how much of the opening that takes.
bool romeFaced=false;
float romeFrame=0.,romeEdge=.048;
// How far along an upright face a point lies: read on the nearer axis, as the named finishes do. The slope comes from
// derivatives and shivers from pixel to pixel; times a place far from the middle of the map it would shake the masonry apart.
float romeAcross(vec3 p, vec3 N) { return abs(N.z) > abs(N.x) * 1.07 ? p.x : p.z; }
// Rain runs under the eaves and damp that rises from the ground, over any kind of wall. Houses people live in are kept: half as much.
vec3 romeWeather(vec3 c, vec2 p, float seed, float top, float much) {
  float run = texture(ancientTile, vec2(p.x * .71 + seed * .37, p.y * .031)).g * .65 + texture(ancientTile, vec2(p.x * 2.6, p.y * .07 + seed * .11)).g * .35;
  float drop = max(top - p.y, 0.), streak = smoothstep(.50, .68, run) * (1. - smoothstep(.15, 2.6, drop));
  c *= 1. - .36 * much * streak;
  // Soot and lichen gather right under the eaves.
  c *= 1. - .26 * much * (1. - smoothstep(.02, .30 + .5 * run, drop));
  float wet = texture(ancientTile, vec2(p.x * .24 + seed * .19, .3)).g;
  float foot = 1. - smoothstep(.0, .10 + .62 * wet * wet, p.y);
  c = mix(c, c * vec3(.63, .60, .54), foot * .75 * much);
  // Dust splashed up from the street.
  return mix(c, vec3(.40, .36, .30), .55 * much * (1. - smoothstep(.0, .10 + .25 * wet, p.y)));
}
// Kiln red is quieter on a weathered wall than in the palette.
vec3 romeClay(vec3 paint) { return mix(paint, dot(paint, vec3(.299, .587, .114)) * vec3(1.17, .985, .80), .70) * 1.48; }
// Old tufa in the open air turns from yellow to a greyish brown.
vec3 romeDry(vec3 c) { return mix(c, dot(c, vec3(.299, .587, .114)) * vec3(1.10, 1., .84), .6); }
// Facing bricks about 26 cm long in courses under 6 cm, sunk dirty joints. From twenty metres the courses are gone and what
// is left are the stains, repairs and lifts of the wall, metres wide, as on the walls that stand in Rome and Ostia.
vec3 romeBrick(vec3 paint, vec2 p, float seed, float fp) {
  vec3 clay = romeClay(paint);
  vec2 o = fract(seed * vec2(.37, .59));
  float big = texture(ancientTile, p * vec2(.055, .047) + o).g, part = texture(ancientTile, p * vec2(.16, .21) + o.yx).g, small = texture(ancientTile, p * .62 + o).g;
  // A repair in other bricks, with a ragged edge.
  float mend = smoothstep(.56, .62, big * .6 + part * .4 + .10 * (small - .5));
  vec3 wall = mix(clay, clay * vec3(.93, .90, .87), mend) * max(1. + .72 * (big - .49) + .50 * (part - .49) + .40 * (small - .49), .5);
  // Rain and soot ran down it for a hundred years.
  wall *= 1. - .17 * smoothstep(.50, .72, texture(ancientTile, vec2(p.x * .43 + o.y, p.y * .035)).g) * (.5 + part);
  wall = mix(wall, dot(wall, vec3(.333)) * vec3(1.10, 1.0, .88), .60 * smoothstep(.50, .66, part));
  float band = mod(p.y, .42);
  // One brick wall in eight has bands of small tufa blocks (opus vittatum mixtum).
  if (hash(vec2(seed + 7., 19.)) < .12 && band > .25 && fp < .09) {
    vec2 q = vec2(p.x / .11 + .5 * step(.335, band), (band - .25) / .085), f = fract(q);
    float e = min(min(f.x, 1. - f.x) * .11, min(f.y, 1. - f.y) * .085);
    vec3 tufa = vec3(.60, .54, .44) * (.70 + .30 * hash(floor(q) + floor(p.y / .42) * 7.) + .30 * part);
    return mix(wall, mix(tufa, vec3(.42, .37, .30), (1. - smoothstep(.002, .008 + fp * .4, e)) * .7), 1. - smoothstep(.03, .09, fp));
  }
  float seen = 1. - smoothstep(.009, .026, fp);
  if (seen > 0.) {
    float rows = p.y / .0233, row = floor(rows), v = fract(rows);
    vec2 cols = vec2(p.x / (.085 + .05 * hash(vec2(row, 3.))) + hash(vec2(row, 41.)) * 7.);
    float u = fract(cols.x), id = hash(vec2(floor(cols.x) + 5., row)), warm = hash(vec2(floor(cols.x) * 1.7 + 13., row * 2.3 + 5.));
    vec3 brick = wall * mix(vec3(.90, .96, 1.02), vec3(1.13, 1.03, .92), warm) * (.86 + .24 * id) * (1. - .30 * step(.94, id));
    float bed = 1. - smoothstep(.10, .24 + fp * 9., min(v, 1. - v)), head = 1. - smoothstep(.03, .09 + fp * 6., min(u, 1. - u));
    // Mortar is pale, but it lies back from the bricks: the upper brick shades it.
    vec3 joint = mix(wall * .40, vec3(.56, .51, .42) * (.7 + .5 * small), .16 + .5 * mend);
    wall = mix(wall, mix(brick, joint, clamp(max(bed, head * .6), 0., 1.) * .70) * 1.09, seen);
    romeSlope += vec2(0., (v - .5) * .30) * seen;
  }
  return wall;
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
  coat *= 1. + .90 * broad + .45 * trowel + .40 * (a.g - .5) + .16 * (b.r - .5) * (1. - smoothstep(.02, .09, fp));
  // Grey dirt lies on it in clouds, and hair cracks run through it from near.
  coat = mix(coat, dot(coat, vec3(.333)) * vec3(1.02, .97, .88) * .82, .62 * smoothstep(.47, .68, a.g * .6 + texture(ancientTile, p * .11 + o).g * .4));
  coat *= 1. - .30 * (1. - smoothstep(.0, .012 + fp, abs(b.g - .5 + .4 * (a.r - .5)))) * (1. - smoothstep(.006, .02, fp)) * smoothstep(.5, .6, a.g);
  // Plaster falls first at the foot and in broad patches. A lip of shadow shows how thick it was.
  float loss = texture(ancientTile, p * .13 + o.yx).g * .58 + texture(ancientTile, p * .34 + o, 1.5).g * .32 + texture(ancientTile, p * 1.21 + o, 2.).g * .10 + .13 * (1. - smoothstep(.0, .75, p.y));
  float edge = loss - (.70 - .13 * age), bare = smoothstep(.0, .010 + fp * .15, edge);
  if (bare <= 0. || fp > .3) return coat;
  vec3 under = bricks ? romeBrick(vec3(.62, .45, .34), p, seed, fp) : ancientRubble(p, b.rg - .5, seed, seed * .5 == floor(seed * .5), fp) * .86;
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
  if (finishKind == ${id.latericium}.) return mix(paint, romeBrick(paint, p, seed, fp), near);
  if (finishKind > .5) return mix(paint, faceFinish(paint, finishKind, p, fp), near);
  float luma = dot(paint, vec3(.299, .587, .114)), sat = max(paint.r, max(paint.g, paint.b)) - min(paint.r, min(paint.g, paint.b));
  float pick = rand(seed, 5., 13.), age = rand(seed, 8., 29.);
  vec3 red = vec3(.47, .235, .175) * (.7 + .5 * luma), wall;
  if (under) {
    float light = .55 + .5 * luma, stain = texture(ancientTile, vec2(p.x * .5, p.y * .06)).g, patchy = texture(ancientTile, p * .1).g;
    wall = pick < .5 ? romeDry(faceFinish(vec3(.56, .49, .38), ${id.yellowTuff}., p * .55, fp * .55)) * .86 : pick < .8 ? romeBrick(vec3(.72, .47, .35), p, seed, fp) : ancientRubble(p, texture(ancientTile, p).rg - .5, seed, true, fp) * .9;
    N = normalize(frame * vec3(romeSlope * near, 1.));
    return mix(paint, wall * light * (.80 + .36 * patchy) * (1. - .34 * smoothstep(.48, .66, stain)), near);
  }
  if (paint.r - paint.g > .17 * (luma + .35) && style < 3.5) {
    // Brick insulae: bare facing, or plastered up to the first floor.
    float skirt = pick < .46 ? 1.49 : 0.;
    romeBare = step(skirt, p.y);
    wall = p.y < skirt ? romePlaster(vec3(.80, .71, .56) * (.62 + .55 * luma), p, seed, age, true, .52, red, fp) : romeBrick(paint, p, seed, fp);
  } else if (style > 3.5 || (sat < .11 && luma > .58 && pick < .5)) {
    vec2 q = vec2(p.x / .46 + .5 * mod(floor(p.y / .24), 2.), p.y / .24), f = fract(q);
    float e = min(min(f.x, 1. - f.x) * .46, min(f.y, 1. - f.y) * .24), tone = rand(seed, floor(q.x) + 9., floor(q.y));
    float seen = 1. - smoothstep(.03, .12, fp), bed = texture(ancientTile, vec2(p.x * .30 + tone, p.y * 1.6)).g - .5;
    wall = paint * vec3(.97, .93, .85) * (.86 + .20 * mix(.5, tone, seen) + .22 * bed + .12 * (texture(ancientTile, p * 1.3).r - .5));
    wall *= 1. - .34 * (1. - smoothstep(.003, .010 + fp * .4, e)) * seen;
  } else {
    float dado = style < 3.5 && pick < .72 ? .46 + .22 * rand(seed, 2., 9.) : 0.;
    wall = romePlaster(paint, p, seed, age, rand(seed, 4., 7.) < .5, dado, rand(seed, 6., 17.) < .68 ? red : vec3(.60, .47, .275) * (.7 + .5 * luma), fp);
  }
  wall = romeWeather(wall, p, seed, top, style < 3.5 ? .5 : 1.);
  N = normalize(frame * vec3(romeSlope * near, 1.));
  return mix(paint, wall, near);
}
`;

// For the models and the low walls of the tiles: only what is brick red and upright, and the tagged garden walls.
export const romeModelChunk = `uniform float closeLook;${romeMasonryChunk}${romeRoofChunk}
// The kerbs of the streets by the hue of their paint (engines/street/three/city-palettes.ts), the top and the face.
bool romeKerb(vec3 c) {
  vec2 hue = c.rb / max(c.g, .001);
  return ${hueOf(ROME_KERB_HUES, .002)};
}
bool romeCloth(vec3 c) {
  vec2 hue = c.rb / max(c.g, .001);
  return ${hueOf(ROME_CLOTH_HUES, CLOTH_SLACK)};
}
bool romeTimber(vec3 c) {
  vec2 hue = c.rb / max(c.g, .001);
  return c.r < .5 && (${hueOf(ROME_TIMBER_HUES, .03)});
}
// Lawns and beds that stand on the models: dark at the end of summer, dry in patches, as on the ground.
bool romeGreen(vec3 c) { return c.g > max(c.r, c.b) * 1.08; }
vec3 romeLawn(vec3 p) { return mix(vec3(.225, .29, .12), vec3(.40, .38, .215), .75 * smoothstep(.44, .70, texture(ancientTile, p.xz * .065).g)) * (.62 + .76 * texture(ancientTile, p.xz * .24).g); }
vec3 romeModel(vec3 c, vec3 p, vec3 N) {
  float fp = length(fwidth(p)), luma = dot(c, vec3(.299, .587, .114));
  if (romeCloth(c)) return c * (.90 + .20 * texture(ancientTile, p.xz * .41).g);
  if (romeTimber(c)) {
    // Beams that stood in sun and rain for years: greyed, with the grain along them.
    float run = romeAcross(p, N);
    vec2 grain = abs(N.y) > .5 ? p.xz * vec2(.6, 4.) : vec2(run * .45, p.y * 5.5);
    return mix(c, luma * vec3(1.16, 1., .83), .62) * (.62 + .72 * texture(ancientTile, grain).g);
  }
  bool clayRed = c.r > c.g * ${CLAY_RED};
  if (N.y > .3 && clayRed) return romeTop(c, p, N, fp);
  // From below one sees the boards that carry the tiles.
  if (N.y < -.3 && clayRed) {
    float across = romeAcross(p, N), board = p.y / .055, beam = abs(fract(across / .26) - .5) * .26;
    vec3 wood = vec3(.33, .26, .195) * (.75 + .4 * texture(ancientTile, vec2(across * .3, board * .9)).g) * (1. - .4 * (1. - smoothstep(.02, .10 + fp * 18., min(fract(board), 1. - fract(board)))) * step(fp, .03));
    return beam < .03 ? wood * 1.35 : wood * (.75 + .25 * smoothstep(.03, .10, beam));
  }
  if (N.y > .6 && romeGreen(c)) return romeLawn(p);
  // The underside of a brick vault.
  if (N.y < -.3 && fp < .34 && luma > .30 && c.r > c.g * 1.24 && c.r > c.b * 1.5) return romeBrick(c, vec2(romeAcross(p, N), abs(N.z) > abs(N.x) * 1.07 ? p.z : p.x), 7., fp) * .9;
  if (romeKerb(c)) {
    float along = dot(p.xz, abs(N.x) > abs(N.z) ? vec2(0., 1.) : vec2(1., 0.)), stone = floor(along / .38);
    return c * vec3(.51, .50, .495) * (.86 + .18 * hash(vec2(stone, 7.)) + .30 * texture(ancientTile, p.xz * .24 + p.y).g - .15);
  }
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
// The travertine between the steps of the Colosseum and its boundary stones: large slabs in rings, worn and dusty.
vec3 romeRound(vec3 c, vec3 p, vec3 N) {
  if (N.y < .9) return c;
  const vec4 ROUND = ${vec(COLOSSEUM_ROUND)}; const vec2 AXIS = ${vec(COLOSSEUM_AXIS)};
  vec2 away = p.xz - ROUND.xy; away = vec2(dot(away, AXIS), dot(away, vec2(-AXIS.y, AXIS.x))) / ROUND.zw;
  float far = length(away), row = (1. - far) * 43. / .55, fp = length(fwidth(p.xz));
  if (far > 1.015 || row > 13.3) return c;
  float turn = atan(away.y, away.x) * 43. / .95 + .5 * mod(floor(row), 2.);
  vec2 slab = vec2(floor(turn), floor(row)), in01 = min(fract(vec2(turn, row)), 1. - fract(vec2(turn, row))) * vec2(.95, .55);
  float seen = 1. - smoothstep(.12, .40, fp), tone = mix(.5, hash(slab), seen), worn = texture(ancientTile, p.xz * .071).g * .5 + texture(ancientTile, p.xz * .27).g * .5;
  float seam = (1. - smoothstep(.007, .007 + fp, min(in01.x, in01.y))) * min(1., .014 / max(fp, .001)) * seen;
  c *= vec3(.80, .785, .76) * (.86 + .20 * tone) * (.72 + .56 * worn);
  return mix(c, vec3(.33, .295, .24), .7 * seam);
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
