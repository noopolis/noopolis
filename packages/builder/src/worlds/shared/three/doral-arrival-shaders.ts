// The finish of the arrival drive over its pictures, matched to the photo: road, lawn, mulch and hedge.
// Each block works on gl_FragColor (linear) in metres of the arrival part; the camera of the photo looks toward -x.
const METRES = "vec3 at = (vDoralWorld - vec3(-151.5, 0.334, -13.5)) * 2.4;\n";

/** In the evening the ground under the two roofs of the drive lies in their shade, with a warm pool below each lamp that runs out onto the drive. */
const CANOPY_LIGHT = `
  float evening = 1.0 - smoothstep(0.30, 0.90, uDoralSunStrength);
  vec2 roofAt = vec2(dot(at.xz - vec2(-14.6, -5.5), vec2(0.384, 0.923)), dot(at.xz - vec2(-14.6, -5.5), vec2(-0.923, 0.384)));
  vec2 frontRoof = smoothstep(vec2(-6.0, -12.0), vec2(1.5, 0.0), roofAt) * smoothstep(vec2(22.2, 20.0), vec2(17.2, 16.0), roofAt);
  vec2 deepRoof = smoothstep(vec2(-11.5, 14.5), vec2(-6.5, 18.0), roofAt) * smoothstep(vec2(25.4, 36.0), vec2(20.4, 31.0), roofAt);
  float roofed = max(frontRoof.x * frontRoof.y, deepRoof.x * deepRoof.y) * evening * smoothstep(1.2, 0.4, at.y);
  vec2 toLamp = (fract(roofAt / 4.2) - 0.5) * 4.2;
  float lampPool = exp(-dot(toLamp, toLamp) * 0.42);
  // The lamps even out what the baked shade of the evening sky left dark here.
  float groundY = mix(dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.56, 0.62);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, groundY * mix(vec3(0.088, 0.065, 0.047), vec3(0.225, 0.137, 0.084), lampPool), roofed);
`;

/** Joints stay the same width in metres. Below one pixel their coverage falls with distance. */
export const STONE_JOINTS = `
  vec2 footprint = max(fwidth(slabAt), vec2(0.0005));
  vec2 edge = abs(fract(slabAt + 0.5) - 0.5);
  vec2 seam = clamp((0.004 - edge) / footprint + 0.5, vec2(0.0), min(vec2(1.0), 0.008 / footprint));
  vec2 bevel = clamp((0.011 - edge) / footprint + 0.5, vec2(0.0), min(vec2(1.0), 0.022 / footprint));
  float joint = max(seam.x, seam.y), lip = max(bevel.x, bevel.y) - joint;
  float block = fract(sin(dot(floor(slabAt), vec2(43.17, 91.73))) * 4157.73);
  float slab = (0.955 + 0.09 * block) * (1.0 - 0.48 * joint + 0.08 * lip);
`;

const COURT = `
  vec2 slabAt = at.xz / vec2(0.90, 0.60);
  ${STONE_JOINTS}
  float patina = smoothstep(0.68, 0.89, doralNoise(at.xz * 1.65) * 0.7 + 0.3 * doralNoise(at.xz * 8.3));
  float light = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  gl_FragColor.rgb = vec3(1.07, 1.0, 0.87) * light * slab * (1.0 - 0.11 * patina);
  gl_FragColor.rgb *= mix(1.0, 0.65, uDoralWet);
`;

export const ARRIVAL_FLOOR = METRES + COURT + CANOPY_LIGHT;
export const COURT_STONE = METRES + COURT + `
  float canopy = smoothstep(-50.0, -45.0, at.x) * (1.0 - smoothstep(-15.5, -11.5, at.x))
    * (1.0 - smoothstep(11.0, 16.0, abs(at.z))) * uDoralSunStrength;
  gl_FragColor.rgb *= 1.0 - 0.58 * canopy;
` + CANOPY_LIGHT;

/** The road mesh reaches past the northern edge of the pool terrace. Let the actual deck show through. */
export const ARRIVAL_ROAD = METRES + `
  float apron = max(17.0, max(28.8 - 0.55 * at.x, 0.38 * at.x - 0.25));
  if (at.z > apron) discard;
  // The stamped stone print stays visible under the broad reflection of the sky.
  vec3 ray = normalize(vDoralWorld - cameraPosition);
  float stamp = 1.0;
  #ifdef USE_MAP
    float average = max(texture2D(map, vMapUv, 12.0).g, .001);
    stamp = clamp(texture2D(map, vMapUv, -.12).g / average, .32, 1.3);
  #endif
  float grain = doralNoise(at.xz * vec2(17., 6.)) * .34 + doralNoise(at.xz * vec2(52., 34.)) * .66;
  float cloud = doralNoise(at.xz * vec2(1.9, .55) + 2.6) * .6 + doralNoise(at.xz * vec2(5.2, 1.6) + 8.1) * .4;
  float damp = smoothstep(.47, .83, doralNoise(at.xz * vec2(.37, .68)) * .65 + cloud * .35);
  float openSky = smoothstep(.30, .58, -ray.z / max(length(ray.xz), .001));
  vec2 gap = abs(fract((at.xz + vec2(.71, 1.23)) / 4.) - .5) * 4.;
  vec2 blur = max(fwidth(at.xz), vec2(.001));
  vec2 cut = (1. - smoothstep(vec2(.003), vec2(.009) + blur, gap)) * min(vec2(1.), vec2(.015) / blur);
  float surface = clamp(1. + 1.14 * (stamp - 1.), .36, 1.26) * (.96 + .20 * (grain - .5) + .28 * (cloud - .5));
  surface *= (1. - .55 * max(cut.x, cut.y)) * (1. - .39 * damp);
  float sheen = pow(1. - abs(ray.y), 5.) * (.012 + .39 * openSky) * (1. + .17 * damp);
  float light = dot(gl_FragColor.rgb, vec3(.2126, .7152, .0722));
  float road = (.191 * light + sheen * (1. - uDoralNight)) * surface;
  vec2 slabAt = at.xz / 1.2;
  ${STONE_JOINTS}
  float inCourt = 1.0 - step(14.4, length(at.xz));
  gl_FragColor.rgb = mix(vec3(0.98, 1.0, 1.025) * road, vec3(1.06, 1.0, 0.9) * light * 1.78 * slab, inCourt);
  gl_FragColor.rgb *= mix(1.0, 0.63, uDoralWet);
` + CANOPY_LIGHT;

/** One green for the ground and its blades: the ground carries short flecks itself, pale blades turn grey-green and never yellow. */
export const ARRIVAL_LAWN = METRES + `
  float away = length((vDoralWorld - cameraPosition) * 2.4);
  float blades = doralNoise(at.xz * vec2(16.0, 58.0)) * 0.55 + doralNoise(at.xz * vec2(31.0, 97.0) + 5.1) * 0.45;
  float tufts = doralNoise(at.xz * vec2(3.2, 7.5)) * 0.6 + doralNoise(at.xz * vec2(1.1, 1.9) + 3.7) * 0.4;
  float near = smoothstep(26.0, 7.0, away);
  float lawnY = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  // Close by the blades stand out; far off they melt into one green.
  lawnY = 0.034 * pow(max(lawnY, 0.0001) / 0.034, mix(1.0, 1.7, near));
  lawnY *= mix(1.0, 0.42 + 1.16 * smoothstep(0.24, 0.76, blades), 0.25 + 0.75 * near) * (0.82 + 0.36 * tufts) * mix(1.17, 1.06, near) * mix(1.0, 0.70, smoothstep(8.0, 4.8, away));
  // Brought to the light and the spread of the photo, patch by patch from 8 to 23 m.
  lawnY = 0.034 * clamp(0.60 + 0.055 * (away - 7.5) + 0.28 * smoothstep(11.2, 13.0, away), 0.54, 1.26) * pow(max(lawnY, 0.0001) / 0.034, 0.82 - 0.12 * smoothstep(9.0, 12.0, away) - 0.26 * smoothstep(14.0, 19.0, away));
  vec3 green = mix(vec3(0.735, 1.137, 0.42), vec3(0.785, 1.115, 0.50), smoothstep(0.02, 0.06, lawnY));
  green = mix(green, vec3(0.90, 1.08, 0.40), 0.20 * smoothstep(0.50, 0.85, doralNoise(at.xz * 0.55 + 9.2)));
  float shade = .61 + .39 * smoothstep(.18, .83, doralNoise(at.xz * .38) * .72 + .28 * tufts);
  // Under the palms, scattered skylight is softer than the direct sun in the light map.
  float skylight = (1. - uDoralNight) / max(uDoralExposure, .28);
  float lawnShade = shade * (.77 + .46 * tufts) * (.26 + 1.48 * blades);
  float reflected = .016 * lawnShade * skylight;
  float sunlit = min(.014, lawnY * .085) * uDoralSunStrength;
  gl_FragColor.rgb = vec3(.75, 1., .48) * reflected + green * sunlit;
  gl_FragColor.rgb *= mix(1.0, 0.72, uDoralWet);
  float pool = min(length(at.xz - vec2(37.8, 7.18)), length(at.xz - vec2(33.19, 1.24)));
  gl_FragColor.rgb += uDoralNight * vec3(.072,.061,.019) * exp(-.91 * pool * pool);
`;

/** Olive plants, damp dark mulch and the clipped hedge, never neon. */
export const ARRIVAL_PLANT = METRES + `
  gl_FragColor.rgb *= 0.78 + 0.44 * (doralNoise(at.xz * 1.4) * 0.55 + doralNoise(at.xz * 9.5) * 0.45);
  float plantY = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  gl_FragColor.rgb = mix(vec3(plantY), gl_FragColor.rgb, 0.52) + vec3(0.008, 0.009, 0.007);
  gl_FragColor.rgb *= mix(1.0, 0.72, uDoralWet);
`;

/** Flower bands and clipped shrubs: single leaves with dark gaps between them, at their true size, over the core and the loose leaves. */
export const ARRIVAL_LEAVES = METRES + `
  vec3 facing = abs(normalize(cross(dFdx(at), dFdy(at)))), step3 = fwidth(at);
  vec2 q = (facing.y > 0.6 ? at.xz : vec2(facing.x > facing.z ? at.z : at.x, at.y)) / 0.055, cell = floor(q);
  float blur = max(max(step3.x, step3.y), step3.z) / 0.055, gap = 9.0, own = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = cell + vec2(float(i), float(j));
    vec3 dice = fract(sin(vec3(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)), dot(c, vec2(74.7, 246.1)))) * 43758.5453);
    vec2 d = q - c - 0.15 - 0.7 * dice.xy;
    float a = dice.z * 6.2832, along = d.x * cos(a) + d.y * sin(a), across = d.y * cos(a) - d.x * sin(a);
    float near = length(vec2(along * 1.05, across * 2.0 / max(0.35, 1.0 - 0.55 * abs(along))));
    if (near < gap) { gap = near; own = fract(dice.x * 7.3 + dice.z * 3.1); }
  }
  float leaf = 1.0 - smoothstep(0.62, 0.62 + max(0.12, blur), gap), sharpLeaf = 1.0 - smoothstep(0.35, 1.1, blur);
  // The loose leaves lean: they take the outline of the leaves on them.
  if (sharpLeaf > 0.5 && facing.y > 0.05 && facing.y < 0.97 && leaf < 0.5) discard;
  gl_FragColor.rgb *= mix(0.80, mix(0.24, (0.50 + 0.95 * own) * (1.12 - 0.35 * gap), leaf), sharpLeaf);
  gl_FragColor.rgb *= mix(1.0, 0.72, uDoralWet);
`;

/** The plaster ceiling of the drive-through: even light between its lamps, in panels with a thin shadow line. */
export const ARRIVAL_CEILING = METRES + `
  float ceilingY = max(dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0001);
  vec2 panel = abs(fract(at.xz / 3.2) - 0.5) * 3.2, thin = fwidth(at.xz);
  float seam = max(smoothstep(1.555 - thin.x, 1.575, panel.x), smoothstep(1.555 - thin.y, 1.575, panel.y));
  gl_FragColor.rgb = vec3(1.17, 0.98, 0.74) * 0.045 * pow(ceilingY / 0.045, 0.28) * (1.0 - 0.45 * seam) * (0.94 + 0.12 * doralNoise(at.xz * 1.7));
`;

/** The stone of the lion fountain as years of water leave it: ochre and brown runs under the bowls, moss where it stays wet, pale grey lions. */
export const FOUNTAIN_STONE = METRES + `
  float stoneY = max(dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0001), middle = mix(0.47, 0.20, smoothstep(0.30, 0.95, uDoralSunStrength));
  // The carving stands out more than the baked light shows it.
  stoneY = middle * max(pow(stoneY / middle, 1.45), 0.26);
  float out1 = length(at.xz), h = at.y;
  float runs = doralNoise(vec2(at.x * 7.0 + at.z * 1.3, h * 0.9)) * 0.5 + doralNoise(vec2(at.z * 7.0 - at.x * 1.3, h * 0.9 + 5.0)) * 0.5;
  float spots = doralNoise(at.xz * 2.1 + h * 1.7) * 0.5 + doralNoise(at.zx * 5.3 - h * 4.1) * 0.3 + doralNoise(at.xz * 17.0 + h * 13.0) * 0.2;
  float shaft = smoothstep(1.15, 0.90, out1) * smoothstep(0.5, 0.8, h) * smoothstep(5.75, 5.45, h);
  float bowls = max(smoothstep(1.85, 2.10, h) * smoothstep(2.95, 2.75, h) * smoothstep(2.6, 2.3, out1), smoothstep(5.05, 5.30, h) * smoothstep(6.05, 5.90, h));
  float pair = smoothstep(5.95, 6.10, h), rim = smoothstep(2.60, 2.72, h) * bowls * step(h, 3.0) + smoothstep(5.82, 5.95, h) * bowls;
  float inner = smoothstep(3.1, 2.7, out1) * smoothstep(0.5, 0.7, h) * smoothstep(2.3, 1.9, h);
  vec3 tint = mix(vec3(0.32, 0.298, 0.273), vec3(0.105, 0.090, 0.065), inner);
  tint = mix(tint, vec3(0.325, 0.288, 0.262), shaft);
  tint = mix(tint, vec3(0.68, 0.58, 0.45), bowls);
  tint = mix(tint, vec3(0.50, 0.42, 0.32), rim * 0.8);
  tint = mix(tint, vec3(0.092, 0.074, 0.060), pair);
  float wetness = max(max(shaft, bowls), 0.7 * inner), foot = smoothstep(0.55, 0.05, h) * smoothstep(3.0, 3.3, out1);
  float ochre = smoothstep(0.38, 0.72, runs) * (0.30 + 0.65 * wetness + 0.45 * foot), moss = smoothstep(0.38, 0.80, spots) * wetness * (1.0 - pair);
  tint *= mix(vec3(1.0), vec3(1.02, 0.80, 0.60), clamp(ochre, 0.0, 0.85));
  tint *= mix(vec3(1.0), vec3(0.66, 0.80, 0.50), 0.8 * moss);
  tint *= 0.52 + 0.96 * smoothstep(0.22, 0.78, spots) + 0.40 * (runs - 0.5);
  gl_FragColor.rgb = stoneY * tint * mix(1.0, 0.72, uDoralWet);
`;
