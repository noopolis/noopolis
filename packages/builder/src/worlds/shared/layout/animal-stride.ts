import type { Point } from "./scene-camera.ts";

// Reserve [2,3) in the instance's step channel for a full cycle. A sine alone loses
// which foot is planted. The other walks and the mechanical dog still use [-1,1].
// The cat's hind paw follows the same-side forepaw after 80% of a stride.
// The paws are .521 frame units apart. Use one cycle of .652 units at the authored leg height.
export const catTune = .25;
const stride = 1.65, catStride = 3.15, catLag = .2;
const unit = (value: number): number => Math.min(1, Math.max(0, value));
// Only the outer legs can swing independently above the paw. Remove the
// phase split before either pair meets at the belly, also on short legs.
function legMask(h: number, x: number, z: number): number {
  const u = unit((h - .32) / .4);
  const outside = unit(Math.abs(z) / .046) * unit((Math.abs(x) - .045) / .085) * unit((.396 - Math.abs(x)) / .1);
  return 1 - u * u * (3 - 2 * u) * (1 - outside);
}

const fract = (value: number): number => value - Math.floor(value);

export function animalStep(distance: number, scale: number, leg: number, tune = 0): number {
  const cycles = distance / ((tune === catTune ? catStride : stride) * scale * leg);
  return Number.isFinite(cycles) ? 2 + fract(cycles) : 0;
}

// +Z is the right side. At a walk the left hind lands first, then left fore,
// right hind and right fore. At a trot opposite diagonals land together.
export function animalPoint(x: number, y: number, z: number, phase: number, wag: number, leg: number): Point {
  const feline = wag === catTune, walk = wag < .5, stance = walk ? .625 : .46;
  const time = fract(phase - (z > 0 ? .5 : 0) - (x > 0 ? feline ? catLag : walk ? .25 : .5 : 0));
  const swing = unit((time - stance) / (1 - stance));
  // Linear retreat cancels world travel until toe-off. Match that speed on landing.
  const advance = (feline ? catStride : stride) * (stance * .5 - time + swing * swing * (3 - 2 * swing));
  const arch = 4 * swing * (1 - swing), lift = arch * arch;
  if (feline) {
    // Smoothly transfer the paw's motion into the shoulder or hip. Keep the centre
    // of the chest continuous where opposite legs meet, and the pads rigid in stance.
    const h = y / leg, a = phase * 2 * Math.PI, front = x > 0;
    const trunk = unit((h - .3) / .95), side = unit(Math.abs(z) / .046);
    const quarter = unit((Math.abs(x) - .045) / .085) * unit((.396 - Math.abs(x)) / .1);
    const limb = unit((1.82 - h) / 1.56) * legMask(h, x, z);
    const bend = limb * (1 - limb) * lift * (front ? .58 : -.55);
    const head = unit((x - .3) / .105), brush = unit((-x - .355) / .104) * unit((y - .38) / .42);
    // Head height and pitch cycle twice per stride. The lateral shift and tail
    // travel cycle once, with the tip lagging the base.
    const rise = Math.cos(2 * a - 1.38), sway = Math.sin(a - .45);
    const rock = .027 * Math.sin(a * 2 - .3) * x + .036 * rise * head;
    const roll = (front ? .06 : .036) * lift * quarter * side;
    return [
      x + leg * (limb * advance + bend + .012 * head * rise),
      y + leg * (.24 * lift * limb + trunk * (rock + roll + .019 * rise)),
      z + trunk * (.013 * sway + .012 * x * Math.cos(a)) + .065 * brush * Math.sin(a - brush * 1.5),
    ];
  }
  const tail = unit((-x - .395) / .046);
  const limb = unit((leg - y) / (.68 * leg)) * (1 - tail) * (walk ? 1 : legMask(y / leg, x, z));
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
float legMask(vec3 p,float h){
  float outside=gaitClamp(abs(p.z)/.046)*gaitClamp((abs(p.x)-.045)/.085)*gaitClamp((.396-abs(p.x))/.1);
  return 1.-smoothstep(.32,.72,h)*(1.-outside);
}
vec3 animalPoint(vec3 p,float phase,float wag,float leg){
  bool feline=wag==${catTune}, walking=wag<.5;
  float stance=walking?.625:.46;
  float time=fract(phase-(p.z>0.?.5:0.)-(p.x>0.?(feline?${catLag}:walking?.25:.5):0.));
  float swing=gaitClamp((time-stance)/(1.-stance));
  float advance=(feline?${catStride}:${stride})*(stance*.5-time+swing*swing*(3.-2.*swing));
  float arch=4.*swing*(1.-swing), lift=arch*arch;
  if(feline){
    float h=p.y/leg, a=6.28318530718*phase;
    float trunk=gaitClamp((h-.3)/.95), side=gaitClamp(abs(p.z)/.046);
    float quarter=gaitClamp((abs(p.x)-.045)/.085)*gaitClamp((.396-abs(p.x))/.1);
    float limb=gaitClamp((1.82-h)/1.56)*legMask(p,h);
    float bend=limb*(1.-limb)*lift*(p.x>0.?.58:-.55);
    float head=gaitClamp((p.x-.3)/.105), brush=gaitClamp((-p.x-.355)/.104)*gaitClamp((p.y-.38)/.42);
    float rise=cos(2.*a-1.38), sway=sin(a-.45);
    float rock=.027*sin(a*2.-.3)*p.x+.036*rise*head;
    float roll=(p.x>0.?.06:.036)*lift*quarter*side;
    return p+vec3(leg*(limb*advance+bend+.012*head*rise),
      leg*(.24*lift*limb+trunk*(rock+roll+.019*rise)),
      trunk*(.013*sway+.012*p.x*cos(a))+.065*brush*sin(a-brush*1.5));
  }
  float tail=gaitClamp((-p.x-.395)/.046);
  float limb=gaitClamp((leg-p.y)/(.68*leg))*(1.-tail)*(walking?1.:legMask(p,p.y/leg));
  float flexion=lift*(1.-limb)*(p.x>0.?.46:-.32);
  float angle=6.28318530718*phase, sway=sin(angle), bounce=-cos(2.*angle);
  float torso=gaitClamp((p.y/leg-.52)*2.);
  return p+vec3(leg*limb*(advance+flexion),
    leg*(.205*lift*limb+torso*(bounce*(walking?.018:.042)-.025*sway*p.x)),
    wag*.13*sway*gaitClamp((-p.x-.4)/.2));
}`;
