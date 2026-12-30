import { STONE_FINISHES, stoneFragmentShader } from "./landmark-stone-shader.ts";

// Hold the face, normal and light fixed. A negative finish samples the light falling onto the square.
export function stoneLightProbe(spill: string) {
  const vertex = `
        uniform float openness; uniform int finish; uniform vec3 at;
        out vec3 vOwn,vOwnNormal,vNormal,skyWorld;
        out vec4 skyCoord,sunShadowCoord,vCastTangent; out vec2 vCastUV;
        flat out ivec3 vKind; out float vOpen;
        void main(){
          gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
          vCastTangent=vec4(0.); vCastUV=vec2(0.); vOwn=at; skyWorld=vec3(0.); vNormal=vOwnNormal=vec3(1.,0.,0.);
          vOpen=openness; vKind=ivec3(finish,7,255); skyCoord=sunShadowCoord=vec4(0.);
        }`;
  // Compare the beam itself on plaster, without confusing rain streaks on the wall for a light stripe.
  const shader = stoneFragmentShader.replace("vec3 flood=FLOODLIGHT", `
    if(kind==PLASTER){fragColor=vec4(vec3(power),1.);return;}
    vec3 flood=FLOODLIGHT`).replace("void main(){", spill + `
        void main(){
          if(vKind.x<0){fragColor=vec4(squareSpill(vec3(.05,.07,.17),vec3(.5),vOwn.xz,nightGlow,vOpen),1.);return;}
        `);
  return { vertex, shader, names: STONE_FINISHES.map(([name]) => name) };
}
