// The soft shadow of a real head (heads/) on what lies under it: pillow, collar, shoulders. Two heads at most, each a
// skull and a jaw: balls in the room's own coordinates; a ball without a size throws nothing.
import { Vector3, Vector4 } from "three";

export const headShade = { headBalls: { value: Array.from({ length: 4 }, () => new Vector4()) }, headLamp: { value: new Vector3(0, 1, 0) } };

export const headShadeChunk = `uniform vec4 headBalls[4]; uniform vec3 headLamp;
float headShadow(vec3 P,vec3 N){
  float light=1., lamp=1.;
  for(int i=0;i<4;i++){
    float r=headBalls[i].w;
    if(r<=0.) continue;
    vec3 d=headBalls[i].xyz-P; float l=length(d);
    if(l>r*6.) continue;
    // How much of the sky the ball takes, and how much of the main light: soft, wider with the distance.
    float open=1.-clamp(dot(N,d/l)*.6+.4,0.,1.)*min(1.,r*r/(l*l));
    float t=dot(d,headLamp), off=length(d-headLamp*t), edge=.35*r+.3*max(t,0.);
    float beam=1.-smoothstep(-r,r,t)*(1.-smoothstep(r-edge,r+edge,off))*min(1.,1.6*r/(r+max(t,0.)));
    light*=mix(1.,open,.8); lamp=min(lamp,beam);
  }
  return (.52+.48*light)*(.64+.36*lamp); // cloth and skin around throw light back into the deepest corner
}
`;
