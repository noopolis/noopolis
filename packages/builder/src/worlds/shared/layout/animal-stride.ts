import type { Point } from "./scene-camera.ts";

// Reserve [2,3) in the instance's step channel for a full cycle. A sine alone loses
// which foot is planted. The other walks and the mechanical dog still use [-1,1].
const stride = 1.65;
const unit = (value: number): number => Math.min(1, Math.max(0, value));
const fract = (value: number): number => value - Math.floor(value);

export function animalStep(distance: number, scale: number, leg: number): number {
  const cycles = distance / (stride * scale * leg);
  return Number.isFinite(cycles) ? 2 + fract(cycles) : 0;
}

// +Z is the right side. At a walk the left hind lands first, then left fore,
// right hind and right fore. At a trot opposite diagonals land together.
export function animalPoint(x: number, y: number, z: number, phase: number, wag: number, leg: number): Point {
  const walk = wag < .5, stance = walk ? .625 : .46;
  const time = fract(phase - (z > 0 ? .5 : 0) - (x > 0 ? walk ? .25 : .5 : 0));
  const swing = unit((time - stance) / (1 - stance));
  // Linear retreat cancels world travel until toe-off. Match that speed on landing.
  const advance = stride * (stance * .5 - time + swing * swing * (3 - 2 * swing));
  const arch = 4 * swing * (1 - swing), lift = arch * arch;
  const tail = unit((-x - .395) / .046);
  const limb = unit((leg - y) / (.68 * leg)) * (1 - tail);
  const flexion = lift * (1 - limb) * (x > 0 ? .46 : -.32);
  const angle = 2 * Math.PI * phase;
  const sway = Math.sin(angle), bounce = -Math.cos(2 * angle);
  const torso = unit((y / leg - .52) * 2);
  return [
    x + leg * limb * (advance + flexion),
    y + leg * (.205 * lift * limb + torso * (bounce * (walk ? .018 : .042) - .025 * sway * x)),
    z + wag * .13 * sway * unit((-x - .4) / .2),
  ];
}

export const animalStrideShader = `
vec3 animalPoint(vec3 p,float phase,float wag,float leg){
  bool walking=wag<.5;
  float stance=walking?.625:.46;
  float time=fract(phase-(p.z>0.?.5:0.)-(p.x>0.?(walking?.25:.5):0.));
  float swing=gaitClamp((time-stance)/(1.-stance));
  float advance=${stride}*(stance*.5-time+swing*swing*(3.-2.*swing));
  float arch=4.*swing*(1.-swing), lift=arch*arch;
  float tail=gaitClamp((-p.x-.395)/.046);
  float limb=gaitClamp((leg-p.y)/(.68*leg))*(1.-tail);
  float flexion=lift*(1.-limb)*(p.x>0.?.46:-.32);
  float angle=6.28318530718*phase, sway=sin(angle), bounce=-cos(2.*angle);
  float torso=gaitClamp((p.y/leg-.52)*2.);
  return p+vec3(leg*limb*(advance+flexion),
    leg*(.205*lift*limb+torso*(bounce*(walking?.018:.042)-.025*sway*p.x)),
    wag*.13*sway*gaitClamp((-p.x-.4)/.2));
}`;
