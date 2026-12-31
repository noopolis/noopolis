// What a library body wears in bed: one plain shirt over its day clothes. The picture says what each place of the body is
// (skin in the alpha, hair and cloth in the zones), so a collar becomes cloth, hair stays hair and skin stays skin.
import { piecesOf, type FaceMesh } from "./flat-pieces.ts";
import type { ResidentMetrics } from "./library/near.ts";

const num = (v: number): string => v.toFixed(4);
/** The height of the chin and of the hollow of the throat. */
export function throatOf({ eyeY, neckY, ratio }: ResidentMetrics): { chin: number; hollow: number } {
  const chin = eyeY - .122 * ratio;
  return { chin, hollow: Math.min(neckY, chin) - .016 * ratio };
}

/** Beads, buttons, a radio, the wire of an earpiece: thin separate pieces around the neck, which nobody wears in bed. */
export function looseJewels(mesh: FaceMesh, m: ResidentMetrics): number[] {
  const { places, kind } = mesh, { hollow } = throatOf(m), near = (i: number) => kind(i) === 0 && Math.abs(places[i * 3 + 1]! - hollow) < .2;
  return piecesOf(mesh, (a, b, c) => near(a) || near(b) || near(c)).filter((list) => {
    const low = [9, 9, 9], high = [-9, -9, -9];
    for (const i of list) for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k]!, places[i * 3 + k]!); high[k] = Math.max(high[k]!, places[i * 3 + k]!); }
    if (high[1]! < hollow - .11 || high[1]! > hollow + .15 || low[1]! > hollow || low[1]! < hollow - .2) return false;
    let area = 0;
    for (let t = 0; t < list.length; t += 3) {
      const [a, b, c] = [list[t]! * 3, list[t + 1]! * 3, list[t + 2]! * 3] as const, side = (to: number, k: number) => places[to + k]! - places[a + k]!;
      area += Math.hypot(side(b, 1) * side(c, 2) - side(b, 2) * side(c, 1), side(b, 2) * side(c, 0) - side(b, 0) * side(c, 2), side(b, 0) * side(c, 1) - side(b, 1) * side(c, 0)) / 2;
    }
    return area < .03 * Math.hypot(high[0]! - low[0]!, high[1]! - low[1]!, high[2]! - low[2]!);
  }).flat();
}

/** Takes the jewellery off and lays a backpack or a hood flat into the mattress. */
export const nightVertex = (m: ResidentMetrics): string => `if(inBed>.5){
          if(position.w<.5 && kind()==0 && min(lid.x,min(lid.y,lid.z))>.99) p=vec3(0.,p.y,0.);
          if((j.x>=1 && j.x<=6) || j.x==30) p.z=max(p.z,${num(-.095 * m.ratio)});
        }`;

/** What a place of the body shows at night, in plain numbers: `shirt`, and of the rest `flesh` (the shadow under a chin that is
 *  marked as cloth) and `bare` (the chest, drawn soft: a chain or its shadow is painted on it). Takes the place `x y z`, how much it
 *  is marked as `skin`, `hair` or `woven`, blue and green over red `blue` `green` and its `light`, the same of
 *  the `cheek`, and the skin around it `around`. */
export function nightRule(m: ResidentMetrics): string {
  const { hollow } = throatOf(m), r = m.ratio;
  return `
    float chest=step(abs(x),.235)*(1.-hair);
    // On the chest all that is not skin or hair is shirt: lapels, ties, straps. Beside the neck only what is marked as cloth.
    float gap=smoothstep(.2,.55,1.-min(1.,skin+hair)),cold=blue/cheekBlue;
    float beside=max(step(z,0.),step(${num(.053 * r)},abs(x)));
    // The inside of a collar is often not marked at all: deep red, or much colder than skin.
    float lining=gap*beside*max(step(y,${num(hollow + .1 * r)})*(1.-smoothstep(.18,.24,green)),step(y,${num(hollow + .055 * r)})*smoothstep(1.8,2.2,cold));
    float shirt=y>${num(hollow)} ? max(lining,min(gap,smoothstep(.08,.3,woven))) : gap;
    float flesh=0.;
    if(y>${num(hollow)} && abs(x)<${num(.05 * r)} && z>0.) flesh=shirt*(1.-smoothstep(.302,.375,blue));
    shirt-=flesh;
    // A dark vest and the inside of its collar can be marked as skin. They are darker and colder than the cheek. A beard is too,
    // but it stays over the throat; dark skin has no such contrast.
    float vest=0.;
    if(y<${num(hollow)}) vest=1.-smoothstep(.5,.62,light/cheek);
    else if(y<${num(hollow + .055 * r)} && abs(x)>${num(.053 * r)}) vest=1.-smoothstep(.62,.78,light/cheek);
    vest*=(1.-hair)*smoothstep(1.06,1.18,cold)*(1.-smoothstep(1.6,1.9,cold))*smoothstep(.13,.18,cheek);
    float bare=smoothstep(.72,.9,around)*(1.-smoothstep(${num(hollow - .004)},${num(hollow + .012)},y))*chest*(1.-vest);
    shirt=max(shirt,vest);
    shirt*=1.-bare;
    // The round neck of the shirt covers the skin below the throat.
    float neck=length(vec2(x,y-${num(hollow - .004 * r)}));
    float opening=mix(.052,.073,smoothstep(-.018,.054,z))*${m.child ? ".88" : "1."};
    float cover=chest*smoothstep(opening-.002,opening+.002,neck)*(1.-smoothstep(${num(hollow + .002 * r)},${num(hollow + .018 * r)},y));
    float seam=(1.-smoothstep(.004,.008,abs(neck-opening-.005)))*cover*(1.-shirt);
    shirt=max(shirt,cover);`;
}

/** The night shirt in `c`. Needs `skinTone` (flat-lids.ts) and the zones `w` and `skin` of the crowd's shader. */
export const nightFragment = (m: ResidentMetrics, cloth: string): string => `
  if(inBed>.5 && vKind==0 && local.y>${num(.81 * m.ratio)} && local.y<${num(m.eyeY + (m.hatted ? .026 : -.03))}){
    const vec3 luma=vec3(.3,.6,.1);
    float lod=.5*log2(max(1e-6,max(dot(lidX,lidX),dot(lidY,lidY))));
    vec3 own=toLinear(textureLod(picture,vStrand.xy,max(0.,lod)).rgb);
    vec4 soft=textureLod(picture,vStrand.xy,log2(float(textureSize(picture,0).x))-5.9);
    float x=local.x,y=local.y,z=local.z,hair=w.x,woven=max(w.y,w.z),around=soft.a;
    vec3 tone=skinTone(x)/vInk[0];
    float blue=own.b/max(own.r,1e-4),green=own.g/max(own.r,1e-4),light=dot(own,luma),cheek=max(1e-4,dot(tone,luma)),cheekBlue=max(.01,tone.b/max(tone.r,1e-4));${nightRule(m)}
    float knit=.017*cos(321.*x+y*13.)*(1.-smoothstep(.002,.009,fwidth(x)));
    N=normalize(mix(N,normalize(vNormal),max(shirt,bare)));
    c=mix(mix(c,own*vInk[0],flesh),toLinear(soft.rgb)*vInk[0],bare);
    c=mix(c,${cloth}*(1.+knit-.31*seam),shirt);
  }`;
