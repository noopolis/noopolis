// The city's light on people drawn as authored characters (person-glb-layer.ts). Their standard materials keep their
// textures, normals and highlights, but outdoors take their light from the chunks that light every other person
// (shader-chunks.ts): sun with cast shadows, sky, moon, street lamps, the soft fill toward the viewer, clouds and haze.
// A mesh asks for it with receiveShadow; without it (indoors) the layer's own lights stay.
//
// The scene's shaders write screen colours whatever they draw into, while three.js encodes its own only on the canvas.
// So this serves the looks that draw the scene offscreen first (detailed-post.ts, cinematic-post.ts, cel-post.ts); in
// the others a character keeps three.js's own shaders.
import { Material, Mesh, type IUniform, type Object3D } from "three";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { lightChunk } from "./light-chunks.ts";
import { personLightChunk } from "./person-light-chunks.ts";
import { skyFragmentChunk, skyVertexChunk } from "./shader-chunks.ts";
import { sunFragmentChunk, sunVertexChunk } from "./sun-chunks.ts";

export type CityUniforms = Readonly<Record<string, IUniform>>;

// The camera keeps its whole transform in the projection (axis-camera.ts), so view space is the world, and the way to
// the eye comes from the scene.
const viewChunk = `uniform highp vec4 viewEye;
uniform vec2 viewAway;
uniform float viewTilt;
vec3 towardEye(vec3 p){
  return viewEye.w>.5 ? viewEye.xyz-p : vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt));
}`;

const vertexHead = `uniform bool receiveShadow;
${eyeDepthUniform}
${viewChunk}
${skyVertexChunk(true)}
${sunVertexChunk()}
void main(){`;

const vertexPlace = `vec3 cityPoint=(modelMatrix*vec4(transformed,1.)).xyz;
skyVertex(cityPoint);
sunVertex(cityPoint);
vViewPosition=receiveShadow ? towardEye(cityPoint) : -mvPosition.xyz;`;

const fragmentHead = `uniform vec3 daylightGain;
uniform float nightGlow;
${viewChunk}
${skyFragmentChunk(true)}
${lightChunk(true)}
${sunFragmentChunk()}
${personLightChunk}
vec3 screenColour(vec3 c){return sRGBTransferOETF(vec4(c,1.)).rgb;}
vec3 cityLight(vec3 ink,vec3 N,vec3 gloss){
  float shadowVis=1.;
  sunBiasScale=4.; sunShadowSoft=.6;
  vec3 c=sunShade(ink,N,false,shadowVis);
  if(nightGlow>0.) c=oldLampKnee(oldNight(c,ink,nightGlow)+ink*(lampLight(lightAt(skyWorld))+responseLight(skyWorld))*nightGlow,nightGlow);
  float night=clamp(nightGlow,0.,1.),facing=max(dot(N,normalize(towardEye(skyWorld))),0.);
  if(sunShadowParams.x<-.5) c+=ink*daylightGain*.3*.95*facing;
  else {
    float sunlit=shadowVis*sunGrade.x*clamp(dot(N,sunDir)*1.5,0.,1.);
    c=mix(personLight(c,ink,sunAmbient,facing,sunlit),c+ink*sunAmbient*mix(1.,.18,night)*.95*facing,night);
    c=screenColour(sRGBTransferEOTF(vec4(c,1.)).rgb+gloss*sunlit);
  }
  return skyTint(c);
}
void main(){`;

// Hair edges soften by coverage (person-custom.ts), which an offscreen target may lack: there their alpha would stay as
// holes in the picture, so they are cut instead.
const fragmentColour = `gl_FragColor.rgb=receiveShadow
  ? cityLight(screenColour(diffuseColor.rgb),normal,reflectedLight.directSpecular) : screenColour(gl_FragColor.rgb);
#ifdef ALPHA_TO_COVERAGE
  if(gl_FragColor.a<.5) discard;
  gl_FragColor.a=1.;
#endif`;

const parts = {
  vertexShader: [["void main() {", vertexHead], ["#include <project_vertex>", "#include <project_vertex>\n" + eyeDepth], ["vViewPosition = - mvPosition.xyz;", vertexPlace]],
  fragmentShader: [["void main() {", fragmentHead], ["#include <colorspace_fragment>", fragmentColour]],
} as const;

/** What a character's materials do before they compile, to read the city's light from the scene's own uniforms. */
export function cityLit(uniforms: CityUniforms): Material["onBeforeCompile"] {
  return (shader) => {
    Object.assign(shader.uniforms, uniforms);
    for (const stage of ["vertexShader", "fragmentShader"] as const) for (const [from, to] of parts[stage]) {
      if (!shader[stage].includes(from)) throw new Error("person light: no " + from);
      shader[stage] = shader[stage].replace(from, () => to);
    }
  };
}

/** Has a character's materials compile with the city's light, or with three.js's own shaders again when unset. */
export function lightCharacter(scene: Object3D, lit: Material["onBeforeCompile"] = Material.prototype.onBeforeCompile): void {
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    for (const material of [node.material].flat() as Material[]) {
      if (material.onBeforeCompile === lit) continue;
      material.onBeforeCompile = lit;
      material.needsUpdate = true;
    }
  });
}
