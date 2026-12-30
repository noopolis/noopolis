import { clayRows } from "./doral-clay.ts";
// The surveyed canopy, terrain and props have daylight baked into their colour.
// Convert the common sky gain to a display scale and let the sky fade at dusk.
export function outdoorGain(mean: number, glow: number): number {
  const night = Math.min(1, Math.max(0, glow));
  return Math.min(1, Math.max(.12, mean / .93)) * (1 - .55 * night * night);
}

// A small light aimed up the bark. The fronds transmit some of the light on
// their lower faces. All instances share the shader and need no extra draws.
const FRONDS = `
  float frond = dot(gl_FragColor.rgb, vec3(.2126,.7152,.0722));
  float veins = dot(diffuseColor.rgb, vec3(.19,.74,.07));
  float through = max(dot(-normalize(vViewPosition), normalize(uDoralSunDir)), 0.);
  float leafLight = (.010 + .028 * sqrt(max(veins, 0.))) * (.8 + .2 * through);
  vec3 transmitted = vec3(.75, 1., .45) * leafLight * (1. - uDoralNight) / max(uDoralExposure, .28);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, frond * vec3(.77, 1.07, .49), .46) * .44 + transmitted;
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
  vec3 reflected = mix(vec3(0.12, 0.15, 0.22), vec3(0.50, 0.36, 0.22), max(porch, lions));
  gl_FragColor.rgb *= mix(vec3(1.0), reflected, nightMix);
`;

// The skyline canopy has no lights of its own. Only its silhouette remains after sunset.
const SKYLINE = `
  gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(0.028, 0.035, 0.055)
    + vec3(0.001, 0.002, 0.006), smoothstep(0.22, 0.98, uDoralNight));
`;

const PLASTER = `
  gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.065, 0.095, 0.17), smoothstep(0.36, 0.98, uDoralNight));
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
  if (part.includes("palm") || /palm_?bark/.test(name)) return (mode === "foliage" ? FRONDS : "") + PALM_LIGHT;
  if (/house_tile|proshop_terra/.test(name)) {
    return clayRows("vDoralWorld * 2.4", "normalize(cross(dFdx(vDoralWorld), dFdy(vDoralWorld)))", "gl_FragColor.rgb") + PLASTER;
  }
  if (mode === "fountain_stone") return PLASTER + BASIN;
  if (part === "golf-cart") return PLASTER;
  if (mode === "paving" || mode === "arrival_road" || /tworowstone|granitekerb/.test(name)) return DRIVE;
  if (/house_(stucco|eave|tile|coral|trim)|proshop_(cream|terra|lime)/.test(name)) return PLASTER;
  return "";
}
