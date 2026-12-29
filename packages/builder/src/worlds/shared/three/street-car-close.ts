// What only the close files of the street cars have: the parts of the cabin, the lamps behind their lenses and the brakes,
// lit by the light worked out for each corner (blender/build_cars.py), and glass one sees through. It adds to the one
// material of all street cars (street-car-paint.ts), so a close car is still one draw and its glass a second.
import { ShaderChunk } from "three";
import { CLOSE_REACH } from "./street-car-catalog.ts";
import type { CarPart } from "./street-car-paint.ts";

export const CLOSE_PARTS: Readonly<Record<string, CarPart>> = {
  car_cloth: { color: 0x333d4e, roughness: .93, metalness: 0, open: true },
  car_fabric: { color: 0x2b2d31, roughness: .9, metalness: 0, open: true },
  car_piping: { color: 0x6b7078, roughness: .8, metalness: 0, open: true },
  car_plastic: { color: 0x2b2c2f, roughness: .62, metalness: 0, open: true },
  car_dash: { color: 0x504b46, roughness: .7, metalness: 0, open: true },
  car_steel: { color: 0x8c9096, roughness: .38, metalness: .8, open: true },
  car_red: { color: 0xa81812, roughness: .4, metalness: 0, open: true },
  car_carpet: { color: 0x1d1e21, roughness: 1, metalness: 0, open: true },
  car_lining: { color: 0xa6a49d, roughness: .95, metalness: 0, open: true },
  car_dial: { color: 0x0a0b0c, roughness: .5, metalness: 0, open: true },
  car_print: { color: 0xd8dad6, roughness: .6, metalness: 0, open: true },
  car_needle: { color: 0xe0461a, roughness: .5, metalness: 0, open: true },
  car_webbing: { color: 0x1a1b1d, roughness: .75, metalness: 0, open: true },
  car_mirror: { color: 0x9aa2a8, roughness: .04, metalness: 1, gloss: .9 },
  car_amber: { color: 0xc85a08, roughness: .16, metalness: 0, coat: 1, open: true },
  car_rubber: { color: 0x101113, roughness: .82, metalness: 0, open: true },
  car_screen: { color: 0x14261f, roughness: .2, metalness: 0, open: true },
  car_disc: { color: 0x8a8d90, roughness: .34, metalness: .85, open: true },
  car_bowl: { color: 0xe4e8ec, roughness: .12, metalness: .92, open: true },
  car_bowl_amber: { color: 0xe07818, roughness: .16, metalness: .6, open: true },
  car_bowl_dark: { color: 0x2a2d31, roughness: .4, metalness: .3, open: true },
  car_bulb: { color: 0xf0f0ea, roughness: .1, metalness: .2, open: true },
  car_reverse: { color: 0x7e302c, roughness: .16, metalness: 0, gloss: .5, open: true },
  car_lens: { color: 0x000000, roughness: .05, metalness: 0, coat: 1, open: true },
  car_window: { color: 0x000000, roughness: .04, metalness: 0, coat: 1, open: true },
  car_cracked: { color: 0x000000, roughness: .1, metalness: 0, coat: 1, open: true }, // A windscreen after a crash.
};
export const CLEAR_CLOSE_PARTS = ["car_lens", "car_window", "car_cracked"] as const;

// From here the clear glass turns to the dark glass of the near model, which takes over at CLOSE_REACH (city units).
const FADE_FROM = 4.4;

interface Shader { vertexShader: string; fragmentShader: string }

// What reaches a corner fills a cone about its side: the sun lights it from inside that cone, soft at the rim.
const SEEN = `
float carShare() { return vCarLight.w * vCarLight.w; }
float carSees(vec3 way) { float rim = sqrt(1. - min(carShare(), 1.)); return smoothstep(rim - .16, rim + .16, dot(normalize(vCarLight.xyz), way) + .12 * carShare()); }
// A weave of threads: over and under in turn, drawn only as far as a thread is wider than a picture dot.
float carWeave(vec2 at, float thread) {
  vec2 q = at / thread, wide = fwidth(q); float seen = 1. - smoothstep(.25, .7, max(wide.x, wide.y));
  vec2 cell = floor(q), in1 = abs(fract(q) - .5); float over = mod(cell.x + cell.y, 2.);
  return mix(1., mix(.72, 1.18, 1. - 2. * mix(in1.x, in1.y, over)), seen);
}
// The slope of moulded plastic: a leather grain of small round bumps, gone where a bump is smaller than a picture dot.
float carBump(vec3 at) { vec3 cell = floor(at), f = fract(at); f = f * f * (3. - 2. * f);
  #define CAR_DOT(x, y, z) fract(sin(dot(cell + vec3(x, y, z), vec3(127.1, 311.7, 74.7))) * 43758.5453)
  return mix(mix(mix(CAR_DOT(0., 0., 0.), CAR_DOT(1., 0., 0.), f.x), mix(CAR_DOT(0., 1., 0.), CAR_DOT(1., 1., 0.), f.x), f.y), mix(mix(CAR_DOT(0., 0., 1.), CAR_DOT(1., 0., 1.), f.x), mix(CAR_DOT(0., 1., 1.), CAR_DOT(1., 1., 1.), f.x), f.y), f.z); }
vec3 carGrain(vec3 at, float size) {
  vec3 q = at / size, wide = fwidth(q); float seen = 1. - smoothstep(.3, .9, max(wide.x, max(wide.y, wide.z))); if (seen <= 0.) return vec3(0.);
  float here = carBump(q); return vec3(carBump(q + vec3(.3, 0., 0.)) - here, carBump(q + vec3(0., .3, 0.)) - here, carBump(q + vec3(0., 0., .3)) - here) * seen;
}
`;

// How near a point of a cracked pane is to a crack (1 on it): splinters, smaller in some places than in others.
const CRACKS = `
vec2 carSpot(vec2 cell) { return fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5453); }
float carCrack(vec2 at, float size, float wide) {
  vec2 q = at / size, cell = floor(q), f = fract(q), near = vec2(0.); float first = 9., second = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)), r = g + carSpot(cell + g) - f; float d = dot(r, r); if (d < first) { first = d; near = r; } }
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 g = vec2(float(x), float(y)), r = g + carSpot(cell + g) - f; if (dot(r - near, r - near) > 1e-5) second = min(second, dot(.5 * (near + r), normalize(r - near))); }
  float dot1 = max(fwidth(q.x), fwidth(q.y)); return (1. - smoothstep(wide, wide + dot1, second)) * min(1., wide * 2. / max(dot1, .001) + .25);
}
`;

const put = (source: string, from: string, to: string): string => {
  if (!source.includes(from)) throw new Error(`The street car shader has no ${from.slice(0, 60)}`);
  return source.replaceAll(from, to);
};

/** Turns the shader of the street cars into the one for their close files. `row` gives a part's place in the table. */
export function closeCarShader(shader: Shader, row: (part: string) => number, clear: boolean): void {
  shader.vertexShader = `attribute vec4 carLight; varying vec4 vCarLight; varying float vCarRoom; varying vec3 vCarAt; varying mat3 vCarTurn;\n${put(shader.vertexShader, "vCarPart = int(carPart + .5);",
    "vCarPart = int(carPart + .5); vCarAt = position; vCarTurn = mat3(instanceMatrix) / length(instanceMatrix[0].xyz); vCarLight = vec4(mat3(instanceMatrix) * ((carLight.xyz * 255. - 128.) / 127.) / length(instanceMatrix[0].xyz), carLight.w); vCarRoom = clamp((length((carLight.xyz * 255. - 128.) / 127.) - .35) / .65, 0., 1.);")}`;
  let f = `varying vec4 vCarLight; varying float vCarRoom; varying vec3 vCarAt; varying mat3 vCarTurn;\n${shader.fragmentShader}`;
  f = put(f, "void main() {", `${SEEN}${clear ? CRACKS : ""}\nvoid main() {`);
  // Behind the paint is the dark inside of the sheet, not the sky.
  f = put(f, "if (!gl_FrontFacing && carExtra.z < .5 || ", `bool carBehind = !gl_FrontFacing && carExtra.z < .5; if (carBehind) { carTint = vec4(vec3(.012), 0.); carSurface = vec4(.9, 0., 0., .5); }
  if (`);
  f = put(f, "float carDark = ", `if (vCarPart == ${row("car_cloth")}) diffuseColor.rgb *= carWeave(vec2(vCarAt.x, vCarAt.y - vCarAt.z), .0024) * (.92 + .20 * step(.5, fract((vCarAt.x + vCarAt.y * .5 - vCarAt.z * .5) / .034)) * step(.5, fract((vCarAt.x - vCarAt.y * .5 + vCarAt.z * .5) / .034)))
    * mix(vec3(1.), vec3(1.18, .72, .80), smoothstep(.40, .44, abs(fract(abs(vCarAt.x) / .24) - .5)) * .5 + smoothstep(.26, .30, abs(fract((vCarAt.y - vCarAt.z) / .34) - .5)) * .5);
  if (vCarPart == ${row("car_fabric")}) diffuseColor.rgb *= carWeave(vec2(vCarAt.x + vCarAt.z, vCarAt.y - vCarAt.z), .0017);
  // Near by one sees the dark bowl behind the red of a lamp.
  if (vCarPart == ${row("car_taillight")}) diffuseColor.rgb *= mix(.62, 1., smoothstep(${FADE_FROM.toFixed(2)}, ${CLOSE_REACH.toFixed(2)}, length(vViewPosition)));
  // The grooves round a tyre, where it faces the road.
  if (vCarPart == ${row("car_tyre")}) diffuseColor.rgb *= 1. - .75 * smoothstep(.30, .38, abs(fract(abs(vCarAt.x) / .031) - .5)) * smoothstep(.75, .5, abs(dot(normalize(vNormal), normalize(vCarTurn[0]))));
  float carDark = `);
  if (!clear) f = put(f, "#include <normal_fragment_maps>", `#include <normal_fragment_maps>
  if (vCarPart == ${row("car_plastic")} || vCarPart == ${row("car_dash")}) normal = normalize(normal - vCarTurn * carGrain(vCarAt, vCarPart == ${row("car_dash")} ? .0021 : .0016) * .55);`);
  f = put(f, "#include <lights_fragment_begin>", ShaderChunk.lights_fragment_begin.replace("getDirectionalLightInfo( directionalLight, directLight );", "getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= carSees(directLight.direction);"));
  f = put(f, "#include <lights_fragment_maps>", `#include <lights_fragment_maps>
  irradiance *= carShare(); iblIrradiance *= carShare();
  // The blue of the sky comes in only through the panes; what lights the cabin has gone round between its grey sides.
  if (vCarPart >= ${row("car_cloth")} && vCarPart != ${row("car_mirror")}) { float blue = .3 + .7 * smoothstep(.5, .9, carShare()); vec3 grey = vec3(.2126, .7152, .0722);
    irradiance = mix(vec3(dot(irradiance, grey)), irradiance, blue); iblIrradiance = mix(vec3(dot(iblIrradiance, grey)), iblIrradiance, blue); radiance = mix(vec3(dot(radiance, grey)), radiance, blue);
    // What seats, doors and roof throw to and fro reaches every side alike, the floor and the underside of the dash too.
    vec3 up = (viewMatrix * vec4(0., 1., 0., 0.)).xyz, sky = vec3(0.);
    #ifdef USE_ENVMAP
      sky += getIBLIrradiance(up);
    #endif
    #if NUM_HEMI_LIGHTS > 0
      sky += getHemisphereLightIrradiance(hemisphereLights[0], up);
    #endif
    irradiance += dot(sky, grey) * .20 * (1. - carShare());
    material.specularF90 = .35; } // Grained plastic and cloth do not shine at a flat angle.
  if (vCarPart != ${row("car_mirror")}) { float open = mix(.06, 1., smoothstep(0., .55, carShare())); radiance *= open; clearcoatRadiance *= open; }`);
  if (f.includes("(.6 + .4 * normal.y)")) f = put(f, "(.6 + .4 * normal.y)", "(.6 + .4 * normal.y) * carShare()");
  // The dials of a driven car glow after dark; the hazard lights of a crashed one blink at any hour.
  f = put(f, "vCarPaint.a * uCarLight.z", "mod(vCarPaint.a, 2.) * uCarLight.z");
  f = put(f, ") * mod(vCarPaint.a, 2.) * uCarLight.z;", `) * mod(vCarPaint.a, 2.) * uCarLight.z;
  if (vCarPart == ${row("car_amber")} || vCarPart == ${row("car_bowl_amber")}) totalEmissiveRadiance += vec3(1.2, .26, 0.) * step(1.5, vCarPaint.a);
  if (vCarPart == ${row("car_print")} || vCarPart == ${row("car_needle")} || vCarPart == ${row("car_screen")}) totalEmissiveRadiance += (vCarPart == ${row("car_needle")} ? vec3(1., .16, .03) : vCarPart == ${row("car_screen")} ? vec3(.06, .42, .2) : vec3(.55, .8, .5)) * .5 * mod(vCarPaint.a, 2.) * uCarLight.z;`);
  // The scene is kept in the tones of the screen. Paint has its tone from its street; the dark things in and on the car
  // get theirs here, or cloth and rubber would all be one black. By day the last step of the picture takes the lowest tones
  // for true black and lifts the next ones hard, so the cabin goes in between: it comes out as a photo shows it.
  // The sun lies in lacquer as a soft streak along the car: the broad shine of the paint below is dim, and nothing ends in an edge.
  if (!clear) f = put(f, "#include <lights_fragment_end>", `#include <lights_fragment_end>
  if (vCarPart == ${row("car_paint")}) {
    reflectedLight.directSpecular *= .05; clearcoatSpecularDirect = vec3(0.);
    #if NUM_DIR_LIGHTS > 0
      vec3 half1 = normalize(directionalLights[0].direction + geometryViewDir), along = normalize(vCarTurn[2] - normal * dot(vCarTurn[2], normal)); float near = max(dot(half1, normal), .05);
      vec2 off = vec2(dot(half1, along) / .40, dot(half1, cross(normal, along)) / .048) / near; float streak = 1. / (1. + dot(off, off));
      clearcoatSpecularDirect = directionalLights[0].color * .70 * streak * sqrt(streak) * smoothstep(0., .02, max(reflectedLight.directDiffuse.r, max(reflectedLight.directDiffuse.g, reflectedLight.directDiffuse.b)));
    #endif
  }`);
  if (!clear) f = put(f, "outgoingLight = min(outgoingLight * carHue, vec3(.8));", "outgoingLight *= carHue; outgoingLight = mix(outgoingLight, .5 + .3 * (1. - exp((.5 - outgoingLight) / .3)), step(.5, outgoingLight));");
  if (!clear) f = put(f, "#include <opaque_fragment>", `if (vCarPart == ${row("car_trim")} || vCarPart == ${row("car_tyre")}) outgoingLight = pow(outgoingLight, vec3(.7));
  if (vCarPart >= ${row("car_cloth")}) {
    // Folds, footwells and what lies under the dash keep little of the light that goes round in the cabin.
    float room = smoothstep(.12, .80, vCarRoom); outgoingLight *= mix(.03, 1.3, room * room);
    vec3 seen = pow(outgoingLight * 1.4, vec3(.4545)), byDay = mix(mix(.036, .054, room) + .205 * pow(seen, vec3(1.2)), .65 * seen, smoothstep(.22, .45, seen));
    outgoingLight = mix(byDay, .65 * seen, uCarLight.z);
  }
#include <opaque_fragment>`);
  else f = put(f, "#include <opaque_fragment>", `// Tempered glass takes some of the light, most where one looks in from the bright street.
  float carEdge = pow(1. - saturate(abs(dot(normal, normalize(vViewPosition)))), 5.);
  float carPane = vCarPart == ${row("car_lens")} ? .05 : gl_FrontFacing ? .44 : .12, carFar = smoothstep(${FADE_FROM.toFixed(2)}, ${CLOSE_REACH.toFixed(2)}, length(vViewPosition));
  carPane = 1. - (1. - carPane) * (1. - .08) * (1. - carEdge);
  outgoingLight *= gl_FrontFacing ? .65 : .12; // From inside, a pane mirrors the dark cabin.
  // What the glass mirrors comes on top of what one sees through it; far off it is the dark pane of the near model.
  if (vCarPart == ${row("car_cracked")}) {
    vec2 at = vec2(vCarAt.x, vCarAt.y - vCarAt.z); float broad = carCrack(at, .11, .012), fine = carCrack(at + 3.7, .030, .035) * smoothstep(.35, .75, sin(at.x * 5.1 + 1.) * sin(at.y * 4.3) * .5 + .5), crack = max(broad, fine * .8);
    outgoingLight += (vec3(.30, .34, .35) + irradiance * .10) * crack; carPane = max(carPane, max(crack * .85, .10 + .22 * smoothstep(.35, .75, sin(at.x * 5.1 + 1.) * sin(at.y * 4.3) * .5 + .5)));
  }
  #include <opaque_fragment>
  gl_FragColor = mix(vec4(outgoingLight + vec3(.0012, .0020, .0017), carPane), vec4((outgoingLight + vec3(.0024, .0037, .006)) * .8, .8), vCarPart == ${row("car_lens")} ? 0. : carFar);`);
  shader.fragmentShader = f;
}
