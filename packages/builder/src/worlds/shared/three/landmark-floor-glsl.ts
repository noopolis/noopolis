// Sun patches and floor mirror of the station halls, worked out from their real roofs, decks and glass fronts.
// Points are in the station's frame: x east, y up, z south.
export const STATION_FLOOR_GLSL = `
float hbfSlabJointMask(vec2 p) {
  vec2 f = abs(fract(p / 1.2) - 0.5) * 2.0;
  return 1.0 - max(smoothstep(0.96, 0.994, f.x), smoothstep(0.96, 0.994, f.y)) * 0.20;
}
// Where the station's own roofs and floors let the sun through, for a point and a sun direction in its frame.
float hbfOpenToSun(vec3 lp, vec3 d) {
  float up = max(d.y, 0.22), open = 1.0;
  if (lp.y < 9.0) {  // Past the curved track deck
    vec2 p = lp.xz + d.xz * ((9.9 - lp.y) / up);
    float off = (p.y + 7.15 - 0.225 * p.x - 0.00081 * p.x * p.x) * 0.975;
    open *= max(smoothstep(-37.6, -38.8, off), smoothstep(35.6, 36.8, off));
  }
  if (lp.y < 4.2) {  // Past the southern first floor gallery and its side decks
    vec2 p = lp.xz + d.xz * ((4.5 - lp.y) / up);
    float deck = max(smoothstep(40.2, 39.4, p.y), smoothstep(13.6, 14.2, abs(p.x)) * smoothstep(62.4, 61.6, p.y));
    open *= 1.0 - deck * smoothstep(20.0, 21.0, p.y);
  }
  if (lp.y < -1.0) {  // Down the open well
    vec2 p = lp.xz + d.xz * ((0.2 - lp.y) / up);
    open *= smoothstep(-16.0, -15.6, p.x) * smoothstep(16.6, 16.2, p.x) * smoothstep(-67.6, -67.2, p.y);
  }
  vec2 roof = lp.xz + d.xz * (max(0.0, 21.5 - lp.y) / up);
  if (lp.y < 9.0) open *= smoothstep(-19.4, -18.4, roof.x) * smoothstep(22.4, 21.4, roof.x);
  float rib = smoothstep(0.03, 0.05, abs(fract(roof.y / 6.27) - 0.5));
  float purlin = smoothstep(0.06, 0.10, abs(fract(roof.x / 1.94) - 0.5));
  float edge = smoothstep(0.06, 0.09, abs(fract(roof.y / 1.57 + 0.25) - 0.5));
  return open * rib * mix(0.35, 1.0, purlin) * mix(0.55, 1.0, edge);
}
// 1 between the two glass fronts and the office walls, 0 outside.
float hbfInHall(vec3 p) {
  float z = p.z - 0.42 * p.x;
  return step(-19.9, p.x) * step(p.x, 22.9) * smoothstep(-87.0, -84.5, z) * smoothstep(73.0, 70.5, z);
}
// Light on painted parts that carry no baked picture: the hall's soft light, the open sky, the lamps and the sun.
vec3 hbfPaintLight(vec3 lp, vec3 ln, vec3 sunDir, vec3 sunCol, float skyGain, float lampGain) {
  float up = 0.5 + 0.5 * ln.y, inside = hbfInHall(lp);
  vec3 soft = mix(mix(vec3(0.36, 0.41, 0.47), vec3(0.98, 1.10, 1.28), up), mix(vec3(0.16, 0.18, 0.21), vec3(0.50, 0.56, 0.63), up), inside);
  vec3 lamps = mix(vec3(0.09, 0.082, 0.070), vec3(0.24, 0.215, 0.180), up);
  float ndl = max(dot(ln, normalize(sunDir)), 0.0);
  // The lower platforms see no sky and stand under close lamps; the hall hangs its own over every floor
  lamps *= skyGain > 0.0 ? mix(1.0, 2.6, inside) : 4.2;
  return soft * skyGain + lamps * lampGain + sunCol * vec3(1.45, 1.70, 2.20) * ndl * mix(0.85, hbfOpenToSun(lp, normalize(sunDir)), inside);
}
vec3 hbfCitySunPatch(vec3 lp, vec3 ln, vec3 sunDir, vec3 sunCol) {
  float ndl = max(dot(normalize(ln), normalize(sunDir)), 0.0);
  if (ndl <= 0.02 || (sunCol.r + sunCol.g + sunCol.b) < 0.01) return vec3(0.0);
  return sunCol * vec3(1.40, 1.55, 1.95) * ndl * hbfOpenToSun(lp, normalize(sunDir));
}
// What a polished floor sees of the skewed glass front ahead, the glass roof and the dark office walls.
// Its corners are soft, as in dull stone.
vec3 hbfHallEndView(vec3 lp, vec3 r, float day) {
  vec3 sky = mix(vec3(0.030, 0.036, 0.050), vec3(0.52, 0.72, 0.84), day);
  vec3 dark = mix(vec3(0.050, 0.046, 0.038), vec3(0.055, 0.075, 0.085), day);
  float along = r.z - 0.42 * r.x;
  float tz = clamp(((along < 0.0 ? -85.1 : 71.1) - lp.z + 0.42 * lp.x) / (abs(along) < 1e-4 ? 1e-4 : along), 0.01, 1e4);
  float tx = (r.x > 0.0 ? 22.6 - lp.x : -19.6 - lp.x) / (abs(r.x) < 1e-4 ? 1e-4 : r.x);
  float ty = (22.5 - lp.y) / max(r.y, 1e-3);
  float front = smoothstep(0.8, 1.5, min(tx, ty) / tz);
  vec3 p = lp + r * tz;
  float net = smoothstep(0.02, 0.10, abs(fract((p.x + 11.3) / 2.07) - 0.5)) * smoothstep(0.02, 0.09, abs(fract((p.y - 4.78) / 1.52 + 0.5) - 0.5));
  float leaf = 0.30 + 0.45 * smoothstep(0.18, 0.32, abs(fract(p.x / 4.35) - 0.5));
  vec3 glass = sky * mix(leaf, 0.72 + 0.28 * net, smoothstep(3.1, 4.0, p.y));
  vec3 q = lp + r * min(tx, ty);
  float roof = smoothstep(0.08, 0.2, abs(fract(q.z / 6.27) - 0.5));
  float pane = smoothstep(0.06, 0.16, abs(fract(q.z / 1.5) - 0.5)) * smoothstep(0.06, 0.16, abs(fract(q.y / 1.5) - 0.5));
  vec3 rest = mix(dark * (0.75 + 0.55 * pane), mix(min(dark * 0.5, sky), sky * 0.62, roof), smoothstep(0.75, 1.35, tx / ty));
  return mix(rest, glass, front);
}
// 1 in the rooms under the track deck and below the ground floor, where lamps give most of the light.
float hbfRoofedOver(vec3 p) {
  if (p.y < -1.0) return step(-27.0, p.x) * step(p.x, 29.5);
  float side = p.y < 4.2 ? smoothstep(13.6, 14.2, abs(p.x)) * step(13.0, p.z) * smoothstep(62.4, 61.6, p.z) : 0.0;
  return hbfInHall(p) * max(side, smoothstep(-47.0, -40.0, p.z) * smoothstep(45.0, 38.0, p.z));
}
// Small round lamps in the ceilings of those rooms; soft, in metres, spreads the same light wider.
float hbfDownlights(vec2 p, float soft) {
  vec2 off = (fract(p / vec2(4.2, 3.0)) - 0.5) * vec2(4.2, 3.0);
  float r = 0.13 + soft;
  return (1.0 - smoothstep(max(r - 2.0 * soft, 0.0) * 0.9, r, length(off))) * 0.0169 / (r * r);
}
// Light on a ceiling: what the floors throw back, and the lamps in it.
vec3 hbfCeilingLight(vec3 lp, vec3 eyeL, vec3 paint) {
  return hbfRoofedOver(lp) * step(lp.y, 9.4) * (paint * vec3(0.36, 0.34, 0.30) + vec3(1.9, 1.75, 1.5) * hbfDownlights(lp.xz, 0.01 + 0.0015 * distance(lp, eyeL)));
}
// What it sees between them: lit shops along both sides, dark ceilings with rows of lamps, the glass fronts far ahead.
vec3 hbfRoomView(vec3 lp, vec3 r, float day) {
  bool below = lp.y < -1.0, upper = lp.y > 4.0;
  float side = below ? 21.0 : 16.8, high = below ? 3.4 : upper ? 4.6 : mix(9.0, 3.9, smoothstep(12.3, 15.3, abs(lp.x)));
  float tx = (r.x > 0.0 ? side - lp.x : side + lp.x) / max(abs(r.x), 1e-3), ty = high / max(r.y, 1e-3), t = min(tx, ty);
  vec3 q = lp + r * t;
  float soft = 0.16 + t * 0.045, y = q.y - lp.y;
  float shop = smoothstep(0.7 - soft, 0.7 + soft, y) * smoothstep(3.1 + soft, 3.1 - soft, y);
  if (!below && !upper) shop += 0.6 * smoothstep(5.2 - soft, 5.2 + soft, y) * smoothstep(7.6 + soft, 7.6 - soft, y);
  shop *= 0.55 + 0.45 * smoothstep(0.02, 0.02 + 2.0 * soft, abs(fract(q.z / 6.0) - 0.5));
  vec3 wall = mix(vec3(0.050, 0.048, 0.044), vec3(0.90, 0.80, 0.62), shop * (below ? 0.10 : 0.62));
  vec3 ceiling = vec3(0.100, 0.096, 0.088) + vec3(2.6, 2.4, 2.1) * hbfDownlights(q.xz, soft * 1.6);
  vec3 room = mix(wall, ceiling, smoothstep(0.75, 1.3, tx / ty)) * mix(1.0, 1.25, day);
  float tz = (r.z < 0.0 ? 42.0 + lp.z : 40.0 - lp.z) / max(abs(r.z), 1e-3);
  if (below || tz <= 0.0) return room;
  return mix(room, hbfHallEndView(lp, r, day), smoothstep(1.0, 1.3, t / tz));
}
vec3 hbfFloorGloss(vec3 lp, vec3 eyeL, float skyGain) {
  vec3 vL = normalize(eyeL - lp);
  vec3 rL = normalize(vec3(-vL.x, abs(vL.y) + 0.001, -vL.z));
  float day = clamp(skyGain / 0.54, 0.0, 1.0);
  vec3 seen = hbfRoomView(lp, rL, day);
  float ahead = mix(smoothstep(-40.0, -47.0, lp.z), smoothstep(38.0, 45.0, lp.z), smoothstep(-0.45, 0.45, rL.z));
  if (lp.y > -1.0 && ahead > 0.0) seen = mix(seen, hbfHallEndView(lp, rL, day), ahead);
  float low = 1.0 - clamp(vL.y, 0.0, 1.0);
  // By day the stone is dull: an even shine far ahead, a little stronger near the glass fronts, with no picture in it
  float front = max(smoothstep(-10.0, -80.0, lp.z), smoothstep(20.0, 75.0, lp.z));
  vec3 dull = vec3(0.30, 0.34, 0.37) * mix(0.10, 0.26, front) * pow(low, 4.0);
  return mix(seen * (0.05 + 0.62 * pow(low, 3.0)) * mix(1.0, 0.62, day), dull, smoothstep(0.1, 0.5, day)) * hbfSlabJointMask(lp.xz);
}`;

/**
 * Daylight contrast for an eye that stands in the halls. The baked daylight alone is dim and even, so the picture's eye
 * exposure opened by up to 1.6 stops and turned black steel and dark coats grey. Full light on what is lit and deep
 * shade beside it keep that exposure near its middle. By night, and for an eye outside, nothing changes.
 */
export const INDOOR_DAY_GLSL = `
// The paint itself, without the shade that the model keeps in its corners
#ifdef USE_MAP
#define HBF_PAINT sampledDiffuseColor.rgb
#else
#define HBF_PAINT diffuseColor.rgb
#endif
vec3 hbfIndoorDay(vec3 c, vec3 paint, float down, vec3 eye, float skyGain) {
  float inside = eye.y < -1.0 ? hbfRoofedOver(eye) : hbfInHall(eye) * (1.0 - smoothstep(9.4, 11.4, eye.y));
  float on = inside * smoothstep(0.25, 0.8, skyGain / 0.54);
  if (on <= 0.0) return c;
  float rooms = eye.y < -1.0 ? 1.0 : hbfRoofedOver(eye) * smoothstep(-36.0, -22.0, eye.z);
  float seen = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  // Grey steel takes light thrown back by the bright floors, so its shaded sides stay slate and never go black
  float tone = dot(paint, vec3(0.2126, 0.7152, 0.0722));
  float steel = smoothstep(0.115, 0.135, tone) * (1.0 - smoothstep(0.23, 0.27, tone)) * (1.0 - smoothstep(0.04, 0.08, max(paint.r, paint.b) - min(paint.r, paint.b)));
  c = mix(c, seen * vec3(0.95, 1.01, 1.06), 0.7 * steel * on);
  float lit = seen * mix(1.0, 2.25, rooms) * pow(seen / 0.18, 0.6);
  if (lit > 0.65) lit = 0.65 + 0.35 * (1.0 - exp((0.65 - lit) / 0.35));
  lit *= mix(1.0, mix(0.62, 1.0, smoothstep(0.34, 0.60, lit)), steel);
  lit += steel * mix(0.17, 0.05, down) * exp(-lit / 0.10);
  vec3 at = vHbfLocalPos;
  // The dark stone under the roofed rooms is polished: lamps and shop fronts lie on it as soft patches, not as white bands
  lit = mix(lit, 0.54 * pow(seen / 0.25, 0.7), rooms * uFloorMirror * step(0.5, vHbfLocalNorm.y));
  // The escalators and stairs of the north well are dark steel, and the walls beside the lower tracks brown and lamp lit
  float flight = step(-1.0, at.x) * step(at.x, 8.5) * step(-68.5, at.z) * step(at.z, -51.0) * step(-7.3, at.y) * step(at.y, 0.2);
  float low = (1.0 - smoothstep(-6.0, -5.0, at.y)) * (1.0 - smoothstep(-69.5, -68.0, at.z));
  lit /= 1.0 + lit * max(2.3 * flight * (1.0 - uFloorMirror), 3.2 * low);
  c *= mix(vec3(1.0), vec3(1.22, 0.96, 0.74), low * on);
  return c * mix(1.0, lit / seen, on);
}
`;

/** What the south front mirrors: the lattice of its own canopy over the sky and the houses across the square. */
export const CANOPY_MIRROR_GLSL = `
vec3 hbfUnderCanopy(vec3 seen, vec3 lp, vec3 r) {
  if (r.z <= 0.0) return seen;
  float rise = (25.5 - 0.02 * (lp.x - 1.0) * (lp.x - 1.0) - lp.y) / max(r.y, 0.02);
  vec3 q = lp + r * rise;
  float across = abs(fract((q.x + 0.4 * q.z) / 1.75) - 0.5), along = abs(fract(q.z / 2.6) - 0.5);
  float open = smoothstep(0.04, 0.12, across) * smoothstep(0.03, 0.09, along);
  return mix(seen, seen * mix(0.14, 0.62, open), smoothstep(23.0, 21.0, rise * r.z));
}
`;
