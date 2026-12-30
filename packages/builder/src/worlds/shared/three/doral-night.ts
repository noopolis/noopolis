import { clayRows } from "./doral-clay.ts";
// The surveyed canopy, terrain and props have daylight baked into their colour.
// Convert the common sky gain to a display scale and let the sky fade at dusk.
export function outdoorGain(mean: number, glow: number): number {
  const night = Math.min(1, Math.max(0, glow));
  return Math.min(1, Math.max(.12, mean / .93)) * (1 - .55 * night * night);
}

// A rib down the centre and leaflets that point toward the tip. Let the gaps close
// when they become smaller than a pixel. Negative v is the smooth crownshaft.
const PINNAE = `
  float edge = abs(vUv.x);
  float ribs = 30. * vUv.y - edge * (2.65 + 1.2 * vUv.y);
  float gap = smoothstep(.74, 1.72, fwidth(ribs));
  float split = fract(ribs);
  if (vUv.y >= 0. && edge > .045) {
    float lengthAt = .78 + .22 * fract(17.37 * floor(ribs));
    if (edge > lengthAt || split > mix(.95 - .46 * edge, 1., gap)) discard;
    diffuseColor.rgb *= mix(.52 + .74 * split, .89, gap);
  }
`;

// The baked vertex colour includes the leaf's own shade. Use the normal of
// the visible face to split direct light between reflection and transmission.
const FRONDS = `
  float incidence = dot(inverseTransformDirection(normal, viewMatrix), uDoralSunDir);
  float direct = smoothstep(.30, .92, uDoralSunStrength);
  float sky = (1. - uDoralNight) / max(uDoralExposure, .28);
  float pigment = sqrt(max(dot(diffuseColor.rgb, vec3(.19,.74,.07)), .0001));
  float scatter = 0.012861 * (.71 + 1.24 * min(pigment, .54));
  vec3 reflected = mix(vec3(1.0237, 1., 0.8293), vec3(.74, 1., .37), direct) * scatter * (1. + .8 * direct) * sky;
  vec3 transmitted = vec3(.68, 1., .31) * (.016 + .18 * pigment) * max(-incidence, 0.);
  vec3 sunward = vec3(.81, 1., .43) * (.012 + .15 * pigment) * max(incidence, 0.);
  gl_FragColor.rgb = mix(.014, .12, direct) * gl_FragColor.rgb + (reflected + direct * (sunward + transmitted)) * (1. - .22 * uDoralWet);
`;

const FIBRE = `
  vec3 stump = vDoralWorld * 2.4;
  float strand = doralNoise(vec2((stump.x + stump.z) * 83., stump.y * 8.));
  float ring = .82 + .18 * smoothstep(.05, .28, fract(stump.y * 5.2 + .14 * strand));
  float wood = clamp(dot(gl_FragColor.rgb, vec3(.213,.715,.072)), .006, .14);
  gl_FragColor.rgb = vec3(1.04,.76,.53) * wood * ring * (.66 + .58 * strand);
`;

const PALM_LIGHT = `
  vec2 foot = (vDoralWorld.xz + vec2(151.5, 13.5)) * 2.4;
  vec2 lamp = abs(foot - vec2(-4.2, 0.1)) - vec2(0., 5.1);
  float nearLamp = 1.0 - smoothstep(0.65, 4.8, length(lamp));
  float groupDistance = min(length(foot - vec2(-11., -16.8)), length(foot - vec2(-10.2, 16.4)));
  nearLamp = max(nearLamp, .83 * (1. - smoothstep(.5, 2.8, groupDistance)));
  float driveLight = min(length(foot - vec2(37.8, 7.18)), length(foot - vec2(33.19, 1.24)));
  driveLight = min(driveLight, min(length(foot - vec2(11.94, -9.57)), length(foot - vec2(8.91, -17.31))));
  nearLamp = max(nearLamp, 1. - smoothstep(.47, 1.56, driveLight));
  float heightM = max(0.0, (vDoralWorld.y - 0.30) * 2.4);
  vec3 worldN = inverseTransformDirection(normal, viewMatrix);
  vec3 towardsLamp = normalize(vec3(0.65, -0.5 - heightM * 0.15, 0.52));
  float facing = max(dot(worldN, towardsLamp), 0.0);
  float spot = nearLamp * (0.21 + 0.95 * facing) / (1.0 + 0.070 * heightM * heightM);
  gl_FragColor.rgb *= mix(.69, .24, uDoralNight);
  gl_FragColor.rgb += uDoralNight * sqrt(clamp(diffuseColor.rgb, 0.0, 1.0)) * vec3(1.0, 0.68, 0.37) * spot;
`;

const DRIVE = `
  float nightMix = smoothstep(0.38, 0.97, uDoralNight);
  vec2 court = (vDoralWorld.xz - vec2(-151.5, -13.5)) * 2.4;
  float porch = 1.0 - smoothstep(4.0, 18.0, length((court + vec2(20.0, 0.0)) * vec2(1.2, 0.68)));
  float lions = 1.0 - smoothstep(2.5, 10.0, length(court));
  vec3 reflected = mix(vec3(0.14, 0.145, 0.17), vec3(0.50, 0.36, 0.22), max(porch, lions));
  gl_FragColor.rgb *= mix(vec3(1.0), reflected, nightMix);
`;

// The skyline canopy has no lights of its own. Only its silhouette remains after sunset.
const SKYLINE = `
  gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(0.028, 0.035, 0.055)
    + vec3(0.001, 0.002, 0.006), smoothstep(0.22, 0.98, uDoralNight));
`;

// The shaded stucco keeps its warm cream pigment when the evening sky is pink
// and indirect sky light dominates.
const LIME = `
  float dusk = (1. - smoothstep(.30, .82, uDoralSunStrength)) * (1. - smoothstep(.04, .72, uDoralNight));
  gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.73, 0.66, 0.51), dusk);
`;

const PLASTER = `
  gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.092, 0.094, 0.112), smoothstep(0.36, 0.98, uDoralNight));
`;

const BASIN = `
  vec3 fountainM = (vDoralWorld - vec3(-151.5, .334, -13.5)) * 2.4;
  vec3 reliefN = inverseTransformDirection(normal, viewMatrix);
  vec2 nearest = vec2(3.8, 0.);
  if(abs(fountainM.z)>abs(fountainM.x)) nearest = nearest.yx;
  vec3 toward = vec3(nearest.x * sign(fountainM.x), .32, nearest.y * sign(fountainM.z)) - fountainM;
  float gradient = (.15 + .85 * max(dot(reliefN, normalize(toward)), 0.)) / (1. + .18 * dot(toward, toward));
  gl_FragColor.rgb += uDoralNight * vec3(1.,.72,.44) * gradient * sqrt(max(diffuseColor.rgb,vec3(0.)));
`;

export function nightFinish(part: string, name: string, mode: string): string {
  if (part === "miami-sky") return SKYLINE;
  if (part === "date-palm" && /trunk|wood/.test(name)) return FIBRE + PALM_LIGHT;
  if (part.includes("palm") || /palm_?bark/.test(name)) return (name === "crownskirt" ? PINNAE : "") + (mode === "foliage" ? FRONDS : "") + PALM_LIGHT;
  if (/house_tile|proshop_terra/.test(name)) {
    return clayRows("(vDoralWorld - vec3(-151.5, .334, -13.5)) * 2.4", "inverseTransformDirection(normal, viewMatrix)", "gl_FragColor.rgb", "uDoralSunDir") + PLASTER;
  }
  if (mode === "fountain_stone") return PLASTER + BASIN;
  if (part === "golf-cart") return PLASTER;
  if (mode === "paving" || mode === "arrival_road" || /tworowstone|granitekerb/.test(name)) return DRIVE;
  if (/house_stucco|proshop_cream/.test(name)) return LIME + PLASTER;
  if (/house_(eave|coral|trim)|proshop_lime/.test(name)) return PLASTER;
  return "";
}
