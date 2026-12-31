// What only the close files of the street cars have: the parts of the cabin, the lamps behind their lenses and the brakes,
// lit by the light worked out for each corner (blender/build_cars.py), and glass one sees through. It adds to the one
// material of all street cars (street-car-paint.ts), so a close car is still one draw and its glass a second.
import { type BufferGeometry, ShaderChunk, Vector3 } from "three";
import { CLOSE_REACH } from "./street-car-catalog.ts";
import { DOOR_PAINT } from "./street-car-doors.ts";
import type { CarPart } from "./street-car-paint.ts";

export const CLOSE_PARTS: Readonly<Record<string, CarPart>> = {
  car_cloth: { color: 0x242323, roughness: .93, metalness: 0, open: true },
  car_fabric: { color: 0x191918, roughness: .9, metalness: 0, open: true },
  car_piping: { color: 0x40403f, roughness: .8, metalness: 0, open: true },
  car_stone: { color: 0xb9b8af, roughness: .66, metalness: 0, open: true },
  car_hide: { color: 0x92918a, roughness: .62, metalness: 0, open: true },
  car_suede: { color: 0x605950, roughness: .81, metalness: 0, open: true },
  car_welt: { color: 0x48433d, roughness: .72, metalness: 0, open: true },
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
  car_reverse: { color: 0xae9082, roughness: .16, metalness: 0, gloss: .5, open: true },
  car_lens: { color: 0x000000, roughness: .05, metalness: 0, coat: 1, open: true },
  car_window: { color: 0x000000, roughness: .04, metalness: 0, coat: 1, open: true },
  car_cracked: { color: 0x000000, roughness: .1, metalness: 0, coat: 1, open: true }, // A windscreen after a crash.
};
const seats: Record<string, readonly [string, string]> = {
  "estate-mid": ["car_stone", "car_hide"], "suv-compact-b": ["car_suede", "car_welt"],
  "box-city": ["car_stone", "car_hide"], "hatch-classic": ["car_suede", "car_welt"],
  "estate-compact": ["car_suede", "car_welt"], "saloon-mid": ["car_suede", "car_welt"],
};

export function upholstery(id: string, name: string): string {
  const seat = seats[id];
  return seat && name === "car_cloth" ? seat[0] : seat && name === "car_fabric" ? seat[1] : name;
}

// Only the outside of a pane has a rubber seal. Weld the positions first, since
// normals split some corners and the centre of a windscreen can be mirrored.
// Interpolate true distances to those edges, in metres, on the glass draw.
export function sealPanes(glass: BufferGeometry, windowRow: number): BufferGeometry {
  const mesh = glass.toNonIndexed(), p = mesh.getAttribute("position"), parts = mesh.getAttribute("carPart");
  const vertices = new Map<string, number>(), edges = new Map<number, number>();
  // A clear pane has no baked diffuse light. Reuse its three bytes so a
  // cut through the glass also interpolates the distance to the original rim.
  const ids = new Uint32Array(p.count), light = mesh.getAttribute("carLight");
  for (let i = 0; i < p.count; i++) {
    if (parts.getX(i) !== windowRow) continue;
    light.setXYZ(i, 1, 1, 1);
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map(x => Math.round(x * 1000)).join(",");
    if (!vertices.has(key)) vertices.set(key, vertices.size);
    ids[i] = vertices.get(key)!;
  }
  const corner = (i: number, k: number) => i - i % 3 + (i + k) % 3;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const face = (i: number, normal: Vector3) => {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, corner(i, 1)).sub(a);
    c.fromBufferAttribute(p, corner(i, 2)).sub(a);
    return normal.crossVectors(b, c).normalize();
  };
  const n = new Vector3(), other = new Vector3(), folded: number[] = [];
  for (let i = 0; i < p.count; i++) {
    if (parts.getX(i) !== windowRow) continue;
    const u = ids[corner(i, 1)]!, v = ids[corner(i, 2)]!;
    const key = Math.min(u, v) * p.count + Math.max(u, v);
    const previous = edges.get(key);
    // Solid panes turn sharply into the reveal instead of ending in an open edge.
    if (previous !== undefined && previous >= 0 && face(i, n).dot(face(previous, other)) < .55) folded.push(i, previous);
    edges.set(key, previous === undefined ? i : -1);
  }
  for (const i of [...edges.values(), ...folded]) {
    if (i < 0) continue;
    a.fromBufferAttribute(p, corner(i, 1));
    b.fromBufferAttribute(p, corner(i, 2)).sub(a);
    c.fromBufferAttribute(p, i).sub(a);
    const altitude = c.cross(b).length() / Math.max(.00001, b.length());
    const at = Math.min(1, Math.max(1 / 255, altitude / 1.6));
    for (let k = 0; k < 3; k++) light.setComponent(corner(i, k), i % 3, k ? 0 : at);
  }
  mesh.setIndex(Array.from({ length: p.count }, (_, i) => i));
  glass.dispose();
  return mesh;
}

export const CLEAR_CLOSE_PARTS = ["car_lens", "car_window", "car_cracked"] as const;

// From here the clear glass turns to the dark glass of the near model, which takes over at CLOSE_REACH (city units).
const FADE_FROM = 4.4;

interface Shader { vertexShader: string; fragmentShader: string }

// What reaches a corner fills a cone about its side: the sun lights it from inside that cone, soft at the rim.
// A handle can cover one corner of a long door triangle. Its contact shadow must not darken the entire panel.
const seen = (paint: number) => `
float carShare() {
  float visible = vCarLight.w * vCarLight.w;
  return vCarPart == ${paint} ? 1. : visible;
}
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

// How near a point of a cracked pane is to a crack (1 on it). Laminated glass breaks from the place it was hit: thin
// straight cracks run out from there, each as far as it got, and finer ones lie across between them, dense at the middle.
const CRACKS = `
varying vec3 vCarCrack;
float carRandom(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7)) + vCarCrack.z) * 43758.5453); }
float carLine(float far, float wide, float dots) { return clamp((wide + dots * .5 - far) / dots, 0., 1.) * min(1., wide * 2. / dots); }
float carRays(vec2 at, float many, float least, float most, float wide, float dots) {
  float r = length(at), turn = (atan(at.y, at.x) / 6.2831853 + .5) * many, ray = floor(turn), own = carRandom(vec2(ray, many));
  float reach = mix(least, most, own * own), bend = .10 * sin(r * 9. + own * 40.) + .05 * sin(r * 31. + own * 70.);
  return carLine(abs(fract(turn) - .5 - (carRandom(vec2(many, ray)) - .5) * .5 - bend) * 6.2831853 / many * r, wide * smoothstep(reach, reach * .6, r), dots) * step(r, reach);
}
float carRings(vec2 at, float many, float wide, float dots) {
  float r = length(at), turn = (atan(at.y, at.x) / 6.2831853 + .5) * many, ray = floor(turn), grow = log(1. + r / .03) * 4.2 + carRandom(vec2(ray, 3.)) * .5 + (fract(turn) - .5) * (carRandom(vec2(ray, 7.)) - .5) * .7, ring = floor(grow);
  float slope = 4.2 / (.03 + r);
  return carLine(abs(fract(grow) - .5) / slope, wide, dots) * step(carRandom(vec2(ray, ring + 11.)), exp(-r * 3.4) * 1.1);
}
`;

const put = (source: string, from: string, to: string): string => {
  if (!source.includes(from)) throw new Error(`The street car shader has no ${from.slice(0, 60)}`);
  return source.replaceAll(from, to);
};

/** Turns the shader of the street cars into the one for their close files. `row` gives a part's place in the table. */
export function closeCarShader(shader: Shader, row: (part: string) => number, clear: boolean): void {
  shader.vertexShader = `${clear ? "attribute vec3 carCrack; varying vec3 vCarCrack;" : ""} attribute vec4 carLight; varying vec4 vCarLight; varying float vCarRoom; varying vec3 vCarAt; varying mat3 vCarTurn;\n${put(shader.vertexShader, "vCarPart = int(carPart + .5);",
    `vCarPart = int(carPart + .5); ${clear ? "vCarCrack = carCrack;" : ""} vCarAt = position; vCarTurn = mat3(instanceMatrix) / length(instanceMatrix[0].xyz); vCarLight = vec4(mat3(instanceMatrix) * ((carLight.xyz * 255. - 128.) / 127.) / length(instanceMatrix[0].xyz), carLight.w); vCarRoom = clamp((length((carLight.xyz * 255. - 128.) / 127.) - .35) / .65, 0., 1.);`)}`;
  // Keep the measurements in the body for collision cuts. Shade both sets of
  // openings on the continuous paint, where a subpixel strip cannot disappear.
  if (!clear) {
    shader.vertexShader = put(shader.vertexShader, "#include <begin_vertex>", `#include <begin_vertex>
  if (int(carPart + .5) == ${row("car_gap")}) transformed = vec3(0.);`);
    shader.vertexShader = "flat varying int vCarBody;\n" + put(shader.vertexShader, "vCarPaint = carPaint;", `
  vCarBody = vCarPart == ${row("car_paint")} ? int(carLight.x * 255. + .5) : 0;
  if (vCarPart == ${row("car_paint")}) vCarLight = vec4(vCarTurn * normal, 1.);
  vCarPaint = carPaint;`);
  }
  let f = `varying vec4 vCarLight; varying float vCarRoom; varying vec3 vCarAt; varying mat3 vCarTurn;\n${shader.fragmentShader}`;
  if (!clear) f = DOOR_PAINT + f;
  if (clear) {
    shader.vertexShader = "varying vec3 vCarSeal;\n" + put(shader.vertexShader, "vCarAt = position;", "vCarAt = position; vCarSeal = carLight.xyz * 1.6;");
    f = "varying vec3 vCarSeal;\n" + f;
  }
  f = put(f, "void main() {", `${seen(row("car_paint"))}${clear ? CRACKS : ""}\nvoid main() {`);
  // Behind the paint is the dark inside of the sheet, not the sky.
  f = put(f, "if (!gl_FrontFacing && carExtra.z < .5 || ", `bool carBehind = !gl_FrontFacing && carExtra.z < .5; if (carBehind) { carTint = vec4(vec3(.012), 0.); carSurface = vec4(.9, 0., 0., .5); }
  if (`);
  f = put(f, "float carDark = ", `if (vCarPart == ${row("car_cloth")} || vCarPart == ${row("car_suede")}) diffuseColor.rgb *= carWeave(vec2(vCarAt.x, vCarAt.y - vCarAt.z), .0024);
  if (vCarPart == ${row("car_fabric")}) diffuseColor.rgb *= carWeave(vec2(vCarAt.x + vCarAt.z, vCarAt.y - vCarAt.z), .0017);
  // Near by one sees the dark bowl behind the red of a lamp.
  if (vCarPart == ${row("car_taillight")}) diffuseColor.rgb *= mix(.62, 1., smoothstep(${FADE_FROM.toFixed(2)}, ${CLOSE_REACH.toFixed(2)}, length(vViewPosition)));
  // The grooves round a tyre, where it faces the road.
  if (vCarPart == ${row("car_tyre")}) diffuseColor.rgb *= 1. - .75 * smoothstep(.30, .38, abs(fract(abs(vCarAt.x) / .031) - .5)) * smoothstep(.75, .5, abs(dot(normalize(vNormal), normalize(vCarTurn[0]))));
  float carDark = `);
  if (!clear) f = put(f, "#include <normal_fragment_maps>", `#include <normal_fragment_maps>
  if (carTint.a > .5 && gl_FrontFacing) {
    // A long triangle can join a recess to the broad face of a door or lid.
    // Follow the panel between the corners, keeping the return at the lip.
    vec4 belt = carBelt[vCarBody];
    vec3 n = normal * vCarTurn;
    float h = (vCarAt.y - belt.x) / (belt.y - belt.x);
    float face;
    vec3 slope;
    if (vCarAt.z < carSplit[vCarBody].z) {
      face = smoothstep(.36, .78, -n.z) * (1.-smoothstep(belt.w-.11, belt.w+.025, abs(vCarAt.x)));
      float roll = -.14 + .24*smoothstep(-.17,.54,h) + .26*smoothstep(.57,.98,h);
      slope = vec3(.19*vCarAt.x, roll, -1.);
    } else {
      float across = smoothstep(.78, .91, abs(n.x)) * smoothstep(belt.w-.02, belt.w+.02, abs(vCarAt.x));
      face = across * (1.-smoothstep(1.06,1.69,abs(vCarAt.z)));
      float roll = -.18 + .24*smoothstep(-.17,.54,h) + .36*smoothstep(.57,.94,h);
      slope = vec3(sign(n.x), roll, .036*vCarAt.z);
    }
    vec3 sheet = vCarTurn * normalize(slope);
    normal = normalize(mix(normal, sheet, .95*face*(1.-smoothstep(.93,1.04,h))));
    nonPerturbedNormal = normal;
  }
  if (vCarPart == ${row("car_plastic")} || vCarPart == ${row("car_dash")} || vCarPart == ${row("car_stone")} || vCarPart == ${row("car_hide")}) normal = normalize(normal - vCarTurn * carGrain(vCarAt, vCarPart == ${row("car_dash")} ? .0021 : .0016) * .55);`);
  f = put(f, "#include <lights_fragment_begin>", ShaderChunk.lights_fragment_begin.replace("getDirectionalLightInfo( directionalLight, directLight );", "getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= carSees(directLight.direction);"));
  f = put(f, "#include <lights_fragment_maps>", `#include <lights_fragment_maps>
  irradiance *= carShare(); iblIrradiance *= carShare();
  // The blue of the sky comes in only through the panes; what lights the cabin has gone round between its grey sides.
  if (vCarPart >= ${row("car_cloth")} && vCarPart != ${row("car_mirror")}) { float blue = .10 + .28 * smoothstep(.5, .9, carShare()); vec3 grey = vec3(.2126, .7152, .0722);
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
  f = put(f, ") * mod(vCarPaint.a,4.) * uCarLight.z;", `) * mod(vCarPaint.a,4.) * uCarLight.z;
  if (vCarPart == ${row("car_amber")} || vCarPart == ${row("car_bowl_amber")}) totalEmissiveRadiance += vec3(1.2, .26, 0.) * step(23.5, vCarPaint.a);
  if (vCarPart == ${row("car_bulb")} || vCarPart == ${row("car_bowl")}) {
    float bulb = vCarPart == ${row("car_bulb")} ? 2. : .19 + .43*pow(abs(dot(normal,normalize(vViewPosition))),6.);
    totalEmissiveRadiance += vec3(1.,.89,.68)*bulb*mod(vCarPaint.a,4.)*uCarLight.z;
  }
  if (vCarPart == ${row("car_print")} || vCarPart == ${row("car_needle")} || vCarPart == ${row("car_screen")}) totalEmissiveRadiance += (vCarPart == ${row("car_needle")} ? vec3(1., .16, .03) : vCarPart == ${row("car_screen")} ? vec3(.06, .42, .2) : vec3(.55, .8, .5)) * .5 * mod(vCarPaint.a,4.) * uCarLight.z;`);
  // The scene is kept in the tones of the screen. Paint has its tone from its street; the dark things in and on the car
  // get theirs here, or cloth and rubber would all be one black. By day the last step of the picture takes the lowest tones
  // for true black and lifts the next ones hard, so the cabin goes in between: it comes out as a photo shows it.
  // The sun lies in lacquer as a soft streak along the car: the broad shine of the paint below is dim, and nothing ends in an edge.
  if (!clear) f = put(f, "#include <lights_fragment_end>", `#include <lights_fragment_end>
  if (vCarPart == ${row("car_paint")}) {
    // The rolled shoulder looks up. Below it the doors turn towards dark paving.
    vec4 belt = carBelt[vCarBody];
    float height = (vCarAt.y - belt.x) / (belt.y - belt.x);
    float side = smoothstep(.66, .91, abs(dot(normal, vCarTurn[0]))) * smoothstep(belt.w-.04, belt.w, abs(vCarAt.x));
    float carShoulder = smoothstep(.59, .87, height);
    float ridge = smoothstep(.70, .83, height) * (1. - smoothstep(.83, .91, height));
    float roll = mix(.44, .86, smoothstep(-.04, .74, height)) + .20 * carShoulder + .065 * ridge;
    float shadeSide = mix(1., roll, side * (1. - uCarLight.w));
    reflectedLight.indirectDiffuse *= shadeSide;
    reflectedLight.directDiffuse *= shadeSide;
    // Keep the windows and lamp streaks at their real strength after dark.
    float sheen = mix(.76, 1.16, carShoulder);
    reflectedLight.indirectSpecular *= mix(1., sheen, side * (1.-uCarLight.w));
    reflectedLight.directSpecular *= .05; clearcoatSpecularDirect = vec3(0.);
    #if NUM_DIR_LIGHTS > 0
      // Projecting the long axis onto an upright end panel gives a zero
      // tangent at its centre. Follow the belt around the corners instead.
      vec3 half1 = normalize(directionalLights[0].direction + geometryViewDir);
      vec3 along = normalize(abs(dot(normal, vCarTurn[1])) < .9 ? cross(vCarTurn[1], normal)
        : vCarTurn[2] - normal * dot(vCarTurn[2], normal));
      float near = max(dot(half1, normal), .05);
      vec2 off = vec2(dot(half1, along) / .40, dot(half1, cross(normal, along)) / .048) / near; float streak = 1. / (1. + dot(off, off));
      clearcoatSpecularDirect = directionalLights[0].color * .70 * streak * sqrt(streak) * smoothstep(0., .02, max(reflectedLight.directDiffuse.r, max(reflectedLight.directDiffuse.g, reflectedLight.directDiffuse.b)));
    #endif
  }`);
  if (!clear) f = put(f, "outgoingLight = min(outgoingLight * carHue, vec3(.8));", "outgoingLight *= carHue; outgoingLight = mix(outgoingLight, .5 + .3 * (1. - exp((.5 - outgoingLight) / .3)), step(.5, outgoingLight));");
  if (!clear) f = put(f, "#include <opaque_fragment>", `if (vCarPart == ${row("car_trim")} || vCarPart == ${row("car_tyre")}) outgoingLight = pow(outgoingLight, vec3(.7));
  if (vCarPart == ${row("car_paint")} && !carBehind) {
    float gap = carShut(vCarAt);
    outgoingLight *= mix(.38, 1., smoothstep(1.8, 5.85, length(vViewPosition)) * gap + 1. - gap);
  }
  if (vCarPart >= ${row("car_cloth")}) {
    // Folds, footwells and what lies under the dash keep little of the light that goes round in the cabin.
    float room = smoothstep(.12, .80, vCarRoom); outgoingLight *= mix(.03, 1.3, room * room);
    vec3 seen = pow(outgoingLight * 1.4, vec3(.4545)), byDay = mix(mix(.042, .066, room) + .227 * pow(seen, vec3(1.2)), .65 * seen, smoothstep(.22, .45, seen));
    // Roof and pillars shade the upholstery. Keep the low light under the
    // dash while holding down pale leather in a shaft of noon sun.
    if (vCarPart <= ${row("car_webbing")}) {
      float lightness = dot(byDay, vec3(.2126, .7152, .0722));
      byDay *= mix(.74, .23, smoothstep(.115, .42, lightness)) * vec3(.93, 1., .96);
      // At night the closed cabin receives only a share of the outside light.
      // Keep that light linear until the final screen conversion.
      outgoingLight = mix(byDay, .18 * outgoingLight, uCarLight.z);
    } else outgoingLight = mix(byDay, .65 * seen, uCarLight.z);
  }
#include <opaque_fragment>`);
  else f = put(f, "#include <opaque_fragment>", `// Reflection rises at grazing angles. A clear pane seen straight on transmits the dark cabin.
  float carEdge = carGlance;
  float carFar = smoothstep(${FADE_FROM.toFixed(2)}, ${CLOSE_REACH.toFixed(2)}, length(vViewPosition));
  float rear = 1.-smoothstep(-.65,-.22,vCarAt.z);
  float tint = .21 + .19 * rear;
  float carPane = gl_FrontFacing ? mix(tint, .93, carEdge) : .09;
  // The daylight probe already includes the exposure of the street. After
  // dark let small, bright windows reach the glass without a broad halo.
  float fresnel = mix(.04, .94, carEdge);
  vec3 reflected = carReflection * vec3(.91, 1., .965) * mix(fresnel * 1.22, pow(fresnel, .61), uCarLight.w);
  reflected *= gl_FrontFacing ? 1. : .09;
  float rim = min(vCarSeal.x, min(vCarSeal.y, vCarSeal.z));
  float aa = clamp(fwidth(rim)*.72, .0005, .009);
  float seal = 1.-smoothstep(.007-aa, .007+aa, rim);
  reflected = mix(reflected, vec3(.014,.017,.016), seal);
  carPane = mix(carPane,.98,seal);
  if (vCarPart == ${row("car_cracked")}) {
    vec2 at = vCarCrack.xy; float r = length(at), dots = max(length(fwidth(at)) * .7, 1e-5);
    float crack = max(max(carRays(at, 21., .16, 1.5, .0011, dots), carRays(at + .002, 47., .06, .42, .0008, dots)), carRings(at, 21., .0008, dots) * .85);
    float crushed = smoothstep(.055, .012, r + .02 * carRandom(floor(at * 420.))) * (.55 + .45 * carRandom(floor(at * 600.))), dust = .16 * exp(-r * 9.);
    crack = max(crack, crushed);
    reflected += (vec3(.34, .38, .39) + irradiance * .12) * (crack + dust * .5); carPane = max(carPane, max(crack * .9, dust));
  }
  #include <opaque_fragment>
  if (vCarPart == ${row("car_lens")}) gl_FragColor = vec4(outgoingLight * .65, .126 + .874 * carEdge);
  else gl_FragColor = mix(vec4(reflected, carPane), gl_FrontFacing ? vec4(.96 * darkPane, .96) : vec4(0.), carFar);`);
  shader.fragmentShader = f;
}
