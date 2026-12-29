import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { sceneInkShader, skyVertexChunk, trafficAttributes } from "./shader-chunks.ts";
import { sunVertexChunk } from "./sun-chunks.ts";

export const vertexShader = `precision highp float;
in vec3 position;
in vec3 color;
in float particleAlpha;
in vec3 normal;
#ifdef AUTHORED_SURFACE
in vec4 surface;
out vec4 finish;
#endif
uniform mat4 projectionMatrix;
${eyeDepthUniform}
uniform mat4 modelMatrix;
out float coverage;
out vec3 lightPoint;
// A close-up body model brings smooth vertex normals (look-smooth.ts); everything else is lit flat, face by face. 2 is a person.
out vec3 smoothNormal;
flat out float smoothLit;
flat out float indoorLit;
flat out float isTraffic;
uniform float indoorPass;
${trafficAttributes}
${sceneInkShader}
${skyVertexChunk(true)}
${sunVertexChunk()}
void main(){
  vec3 local=trafficPass?worldPoint(position):position;
  vec4 world4=modelMatrix*vec4(local,1.0);
  vec3 world=world4.xyz;
  skyVertex(world);
  sunVertex(world);
  lightPoint=world;
  // itemRoom: 1 a lamp-lit window figure, 2 smooth close-up normals, 4 a body indoors (traffic-models.ts), 8 a tree, 16 street masonry.
  bool smoothed=trafficPass && mod(floor(itemRoom*.5),2.)>.5;
  indoorLit=trafficPass ? mod(floor(itemRoom*.25),2.) : indoorPass;
  // Rigid street stone uses the same mineral texture as the city. Spare vehicles, boats (2), water and bronze.
  isTraffic=trafficPass && (itemRoom<15.5 || itemRoom>23.5 || color.b>color.r) ? (itemRoom>31.5 ? 2. : itemRoom>24.1 && itemRoom<24.9 ? 1.25 : 1.) : 0.;
  // -1 is a rigid model indoors, seen from a step away: city coordinates are too coarse there for a face's own slope,
  // so its place from its own origin rides along instead of a normal.
#ifdef AUTHORED_SURFACE
  bool rigid=trafficPass && !smoothed && indoorLit>.5 && itemGait.x==0.;
#else
  const bool rigid=false; // station boards and other plain models keep their look
#endif
  smoothLit=smoothed?(itemGait.x>7.5?2.:1.):rigid?-1.:0.;
  smoothNormal=smoothed?mat3(modelMatrix)*(worldPoint(position+normal*.02)-local):rigid?world-itemAtScale.xyz:vec3(0.);
  coverage=particleAlpha;
#ifdef AUTHORED_SURFACE
  finish=surface;
#endif
  gl_Position=projectionMatrix*world4;
  ${eyeDepth}
  sceneInk(color);
}`;
