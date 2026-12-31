// One material for a whole parked car: every part of a model (paint, glass, tyre, rim, lamp, plate) is a row of a small
// table, so all cars of one model draw together. Paint and glass mirror the sky, the house row and the lit street by angle.
import type { CityPlates } from "@noopolis/model";
import { Color, CustomBlending, DoubleSide, MeshPhysicalMaterial, OneFactor, OneMinusSrcAlphaFactor, ShaderChunk, Vector3, Vector4, type Texture } from "three";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { reflectStreet, type CarStreet } from "./street-car-reflections.ts";
import { lampFieldChunk } from "./lamp-field.ts";
import { lightChunk } from "./light-chunks.ts";

export interface CarPart {
  readonly color: number; readonly roughness: number; readonly metalness: number;
  readonly coat?: number; readonly mirror?: number; readonly gloss?: number;
  /** Open shells show both faces, so nobody looks through a wheel arch. */
  readonly open?: boolean;
  /** Its own light after dark: a plate or reflector that catches the street lamps. */
  readonly night?: number;
}

// `mirror` is how much of the street a part gives back when seen straight on, `gloss` how strong its street is.
const PARTS: Readonly<Record<string, CarPart>> = {
  car_paint: { color: 0xffffff, roughness: 0.32, metalness: 0.08, coat: 1, mirror: 0.13, gloss: 0.8 },
  car_glass: { color: 0x080c12, roughness: 0.06, metalness: 0.04, coat: 1, mirror: 0.09, gloss: 1.05 },
  car_tyre: { color: 0x1b1c1f, roughness: 0.9, metalness: 0.02, gloss: 0.6, open: true },
  car_rim: { color: 0x9ea5ae, roughness: 0.3, metalness: 0.82, gloss: 0.88, open: true },
  car_chrome: { color: 0xdce0e6, roughness: 0.16, metalness: 0.9, gloss: 0.9 },
  car_headlight: { color: 0x7c8692, roughness: 0.1, metalness: 0.58, coat: 1, gloss: 1.1 },
  car_taillight: { color: 0x8f0d12, roughness: 0.16, metalness: 0.12, gloss: 0.85, night: 0.1 },
  car_plate_yellow: { color: 0xe6be22, roughness: 0.36, metalness: 0.06, gloss: 0.5, night: 0.1 },
  car_plate_blue: { color: 0x123896, roughness: 0.36, metalness: 0.06, gloss: 0.5, night: 0.1 },
  car_interior: { color: 0x26282c, roughness: 0.85, metalness: 0, gloss: 0.6, open: true },
  car_trim: { color: 0x1c1e22, roughness: 0.52, metalness: 0.1, gloss: 0.7, open: true },
  car_gap: { color: 0x12141a, roughness: .8, metalness: 0, open: true },
  car_taxi: { color: 0xffc742, roughness: .34, metalness: 0, night: 1.6 },
  // The second blue strip, which every model carries and only some cities show (street-car-models.ts).
  car_plate_right: { color: 0x123896, roughness: 0.36, metalness: 0.06, gloss: 0.5, night: 0.1 },
};
const NAMES = Object.keys(PARTS);

/** What a close file has beyond these parts, loaded with the first one (street-car-close.ts): more rows of the table, those
 * of them one can see through, and what its shader does with them. */
export interface CloseCarParts {
  readonly CLOSE_PARTS: Readonly<Record<string, CarPart>>;
  readonly CLEAR_CLOSE_PARTS: readonly string[];
  closeCarShader(shader: { vertexShader: string; fragmentShader: string }, row: (part: string) => number, clear: boolean): void;
}

/** The row of a model's material in the part table, whose last rows are those of the close files; anything unnamed is trim. */
export const streetCarPart = (material: string, more?: CloseCarParts): number => {
  const name = material.toLowerCase().replace(/@.*/, ""), close = more ? Object.keys(more.CLOSE_PARTS).indexOf(name) : -1;
  if (close >= 0) return NAMES.length + close;
  const at = NAMES.findIndex((part) => name.includes(part));
  return at < 0 ? NAMES.indexOf("car_trim") : at;
};
/** Whether one can see through a part. */
export const clearCarPart = (row: number, more?: CloseCarParts): boolean => row === NAMES.indexOf("car_glass") || !!more?.CLEAR_CLOSE_PARTS.some((part) => streetCarPart(part, more) === row);
export const STRIP_PART = NAMES.indexOf("car_plate_blue"), RIGHT_STRIP_PART = NAMES.indexOf("car_plate_right");

/** The fourth number of the plate uniform for the models' own yellow plates; else it is how many blue strips show. */
export const OWN_PLATES = -1;
export function platesInto(plate: Vector4, plates: CityPlates | undefined): void {
  if (!plates) { plate.w = OWN_PLATES; return; }
  const { r, g, b } = new Color(plates.color);
  plate.set(r, g, b, plates.strip === "both" ? 2 : plates.strip ? 1 : 0);
}

export interface StreetCarUniforms {
  eye: { value: Vector3 };
  /** x: strength of the mirrored street, y: how much more of it dark paint shows, z: light of driving lamps, w: night. */
  light: { value: Vector4 };
  /** The city's number plates: their colour and how many blue strips they have (platesInto). */
  plate: { value: Vector4 };
  /** The depth line every shader of the scene shares (eye-depth.ts). */
  depth: { value: number[] };
  /** The night light of the map (light-chunks.ts), or nothing: then no lamp lights a car. */
  street?: CarStreet["uniforms"];
  night: Readonly<Record<string, { value: unknown }>>;
}

// The street lamps round a car light its roof from above and its flanks from their side, as they do a bus (lamp-field.ts).
// Where a street has no field yet the baked light does. Lacquer has a sheen of its own, so black paint is never a hole.
const STREET_LAMPS = `
  if (nightGlow > 0.) {
    vec3 carAt = uCarEye - vViewPosition, soft = lampLight(lightAt(carAt)) * (.6 + .4 * normal.y) * nightGlow;
    vec3 near = nightSpill(carAt, normal) + nightLamp * groundLamp(carAt.xz) * max(normal.y, 0.) * nightGlow;
    vec3 fall = max(soft + responseLight(carAt) * nightGlow, near);
    vec3 shown = (sqrt(max(diffuseColor.rgb, vec3(0.))) * .6 + NIGHT_SHEEN * .3 * step(.5, carSurface.z)) * fall;
    totalEmissiveRadiance += shown / (1. + nightLuma(shown) * 1.6);
  }`;

export function streetCarMaterial(env: Texture | null, uniforms: StreetCarUniforms, clearGlass: boolean, close?: CloseCarParts): MeshPhysicalMaterial {
  const rows = Object.values(close ? { ...PARTS, ...close.CLOSE_PARTS } : PARTS), COUNT = rows.length, color = new Color();
  const tint = rows.map((p, i) => { color.setHex(p.color); return new Vector4(color.r, color.g, color.b, i === 0 ? 1 : 0); });
  const surface = rows.map((p) => new Vector4(p.roughness, p.metalness, p.coat ?? 0, p.gloss ?? 1));
  const extra = rows.map((p) => new Vector3(p.mirror ?? 0.04, p.night ?? 0, p.open ? 1 : 0));
  const material = new MeshPhysicalMaterial({
    side: DoubleSide, clearcoat: 1, clearcoatRoughness: 0.1, envMap: env,
    ...(clearGlass && { transparent: true, opacity: 0.8, depthWrite: false }),
    ...(clearGlass && close && { forceSinglePass: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }),
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms.night, uniforms.street, {
      uCarEye: uniforms.eye, eyeDepth: uniforms.depth, uCarLight: uniforms.light, uCarPlate: uniforms.plate, uPartTint: { value: tint }, uPartSurface: { value: surface }, uPartExtra: { value: extra },
    });
    // The axis camera folds its view into the projection, so the true eye comes in as a uniform.
    shader.vertexShader = `attribute float carPart; attribute vec4 carPaint; uniform vec3 uCarEye; ${eyeDepthUniform} flat varying int vCarPart; flat varying vec4 vCarPaint; flat varying float vBrake; varying vec3 vCarPoint;\n`
      + shader.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n" + eyeDepth).replace("vViewPosition = - mvPosition.xyz;", "vViewPosition = uCarEye - mvPosition.xyz; vCarPart = int(carPart + .5); vCarPaint = carPaint; vCarPoint = position; vBrake = float(carPaint.a < 0.); vCarPaint.a = abs(carPaint.a);");
    const lamps = `vCarPart == ${NAMES.indexOf("car_headlight")} ? vec3(1., .91, .66) * 3. : vCarPart == ${NAMES.indexOf("car_taillight")} ? vec3(.29, .004, .001) : vec3(0.)`;
    shader.fragmentShader = `flat varying int vCarPart; flat varying vec4 vCarPaint; flat varying float vBrake; varying vec3 vCarPoint; uniform vec4 uCarLight; uniform vec4 uCarPlate;
uniform vec4 uPartTint[${COUNT}]; uniform vec4 uPartSurface[${COUNT}]; uniform vec3 uPartExtra[${COUNT}]; float carStreet = 1., carGround = 1.; vec3 carHue = vec3(1.), carReflection = vec3(.048,.062,.084);${uniforms.night["lightMap"] ? `\nuniform vec3 uCarEye;\nuniform float nightGlow;\nuniform vec4 skyEye;\nuniform vec3 skyFront;\n#define STREET_BODIES\n${lightChunk(true)}\n${lampFieldChunk}` : ""}\n`
      + shader.fragmentShader
        .replace("#include <envmap_physical_pars_fragment>", ShaderChunk.envmap_physical_pars_fragment.replace("envMapIntensity", "carGround").replaceAll("envMapIntensity", "carStreet"))
        .replace("#include <color_fragment>", `vec4 carTint = uPartTint[vCarPart], carSurface = uPartSurface[vCarPart]; vec3 carExtra = uPartExtra[vCarPart];
  if (vCarPart == ${NAMES.indexOf("car_taxi")} && mod(vCarPaint.a,8.) < 4.) discard;
  if (!gl_FrontFacing && carExtra.z < .5 || vCarPart == ${RIGHT_STRIP_PART} && uCarPlate.w < 1.5) discard;
  if (uCarPlate.w > -.5 && (vCarPart == ${NAMES.indexOf("car_plate_yellow")} || vCarPart == ${STRIP_PART} && uCarPlate.w < .5)) carTint.rgb = uCarPlate.rgb;
  diffuseColor.rgb = mix(carTint.rgb, .96 * vCarPaint.rgb + .011, carTint.a);
  // Fine road spray settles low on the doors and wheel faces. Its coarse film dulls the lacquer at the sills.
  if (carTint.a > .5 || vCarPart == ${NAMES.indexOf("car_rim")} || vCarPart == ${NAMES.indexOf("car_tyre")}) {
    float soil = (1.-smoothstep(.2,.62,vCarPoint.y)) * (.65 + .22*sin(vCarPoint.z * 15. + vCarPoint.y * 41.) + .13*sin(vCarPoint.z * 79.));
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.086,.069,.055),.16*soil);
    carSurface.x += .13*soil;
  }
  float carDark = 1. - smoothstep(.0, .2, dot(diffuseColor.rgb, vec3(.2126, .7152, .0722)));
  // A dark colour stays that colour under the mirrored street: a wine red car is no grey one.
  carHue = mix(vec3(1.), min(diffuseColor.rgb / max(dot(diffuseColor.rgb, vec3(.2126, .7152, .0722)), .001), vec3(2.6)), .34 * carDark * carTint.a)
    * (1. - .38 * carDark * carTint.a * smoothstep(.5, .9, 1. - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)) / max(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), .001)));
  // The street in its paint would turn a dark red car bright red in the sun.
  carHue *= 1. - .42 * (1. - uCarLight.w) * carTint.a * smoothstep(.01, .03, diffuseColor.r - max(diffuseColor.g, diffuseColor.b));
  carGround = carSurface.w * uCarLight.x; carStreet = carGround * (1. + uCarLight.y * carDark * step(.5, carSurface.z));`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = carSurface.x;")
        .replace("#include <metalnessmap_fragment>", "float metalnessFactor = carSurface.y;")
        .replace("#include <emissivemap_fragment>", `totalEmissiveRadiance = diffuseColor.rgb * carExtra.y * uCarLight.w + (${lamps}) * mod(vCarPaint.a,4.) * uCarLight.z;${uniforms.night["lightMap"] ? STREET_LAMPS : ""}
  if (vCarPart == ${NAMES.indexOf("car_taillight")}) {
    vec2 cell = vec2(abs(vCarPoint.x) + abs(vCarPoint.z) * .32, vCarPoint.y) / vec2(.023,.018);
    float ribs = 1.-smoothstep(.12,.48,length(fract(cell)-.5));
    float face = mix(.5,ribs,1.-smoothstep(.26,.8,max(fwidth(cell.x),fwidth(cell.y))));
    float brake = vBrake * (.5 + .5*face);
    totalEmissiveRadiance += vec3(1.,.017,.005)*(brake + mod(vCarPaint.a,4.)*uCarLight.z*face*.35);
    totalEmissiveRadiance += vec3(.07,.001,.001)*(.5+face)*(1.-uCarLight.w);
  }
  if(vCarPaint.a>=8. && (vCarPaint.a>=24. || ((vCarPaint.a<16.)==(vCarPoint.x>0.))) &&
     (vCarPart==${NAMES.indexOf("car_taillight")} || vCarPart==${NAMES.indexOf("car_headlight")} || vCarPart==${close ? streetCarPart("car_lens", close) : -1})){
    totalEmissiveRadiance=mix(totalEmissiveRadiance,vec3(1.7,.34,.005),smoothstep(.48,.63,abs(vCarPoint.x)));
  }`)
        // The sun and the lamps glint in paint and glass, but never burn a white hole in them.
        .replace("#include <opaque_fragment>", `outgoingLight = min(outgoingLight * carHue, vec3(.8));
  // The pane seen at the end of the cabin fade is the same one drawn on the simpler shell.
  float carGlance = pow(1. - saturate(abs(dot(normal, normalize(vViewPosition)))), 4.);
  vec3 darkPane = vec3(.006, .009, .013) + carReflection * (mix(.12, .24, uCarLight.w) + .52 * carGlance);
  if (vCarPart == ${NAMES.indexOf("car_glass")}) { outgoingLight = darkPane; diffuseColor.a = .96; }
  if (vCarPart == ${NAMES.indexOf("car_taillight")} && vBrake < .5 && vCarPaint.a < 8.)
    outgoingLight *= mix(1., .79, smoothstep(4., 6., length(vViewPosition)) * (1.-uCarLight.w));
#include <opaque_fragment>`)
        .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>
  material.clearcoat *= carSurface.z;
  material.specularColor = vec3(carExtra.x); material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);`);
    if (uniforms.street && uniforms.night["lightMap"]) reflectStreet(shader, !!uniforms.night["sunShadowMap"]);
    close?.closeCarShader(shader, (part) => streetCarPart(part, close), clearGlass);
  };
  material.customProgramCacheKey = () => `street-car-${close ? "close" : "parts"}-${clearGlass ? "glass" : "body"}-${!!uniforms.night["sunShadowMap"]}`;
  return material;
}
