import { clayRows } from "./doral-clay.ts";
// The surveyed canopy, terrain and props have daylight baked into their colour.
// Convert the common sky gain to a display scale and let the sky fade at dusk.
export function outdoorGain(mean: number, glow: number): number {
  const night = Math.min(1, Math.max(0, glow));
  return Math.min(1, Math.max(.12, mean / .93)) * (1 - .55 * night * night);
}

// A small light aimed up the bark. The fronds transmit some of the light on
// their lower faces. All instances share the shader and need no extra draws.
const PALM_LIGHT = `
  vec2 foot = (vDoralWorld.xz + vec2(151.5, 13.5)) * 2.4;
  vec2 lamp = abs(foot - vec2(-4.2, 0.1)) - vec2(0., 5.1);
  float nearLamp = 1.0 - smoothstep(0.65, 4.8, length(lamp));
  float heightM = max(0.0, (vDoralWorld.y - 0.30) * 2.4);
  vec3 worldN = inverseTransformDirection(normal, viewMatrix);
  vec3 towardsLamp = normalize(vec3(0.65, -0.5 - heightM * 0.15, 0.52));
  float facing = max(dot(worldN, towardsLamp), 0.0);
  float spot = nearLamp * (0.09 + 0.56 * facing) / (1.0 + 0.25 * heightM * heightM);
  gl_FragColor.rgb *= mix(1.0, 0.24, uDoralNight);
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

export function nightFinish(part: string, name: string, mode: string): string {
  if (part === "miami-sky") return SKYLINE;
  if (part.includes("palm") || /palm_?bark/.test(name)) return PALM_LIGHT;
  if (/house_tile|proshop_terra/.test(name)) {
    return clayRows("vDoralWorld * 2.4", "normalize(cross(dFdx(vDoralWorld), dFdy(vDoralWorld)))", "gl_FragColor.rgb") + PLASTER;
  }
  if (mode === "fountain_stone" || part === "golf-cart") return PLASTER;
  if (mode === "paving" || mode === "arrival_road" || /tworowstone|granitekerb/.test(name)) return DRIVE;
  if (/house_(stucco|eave|tile|coral|trim)|proshop_(cream|terra|lime)/.test(name)) return PLASTER;
  return "";
}
