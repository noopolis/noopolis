import { smooth } from "../../core/index.ts";

// Height of the back of the shoe above the floor, in bind metres.
export const heelHeight = .043;

// The bed supports the hips until the feet take the weight.
export function sockDrop(exit: number) {
  return heelHeight * smooth(.82, 1, exit);
}

// A long stride can place both feet out of reach. In a standing pose
// both soles stay horizontal, so their packed Y translations give the
// clearance below each foot. Keep the higher foot free to swing.
export function walkingDrop(motion: Int16Array) {
  const support = Math.min(motion[61 * 8 + 5]!, motion[64 * 8 + 5]!);
  return heelHeight + support * 4 / 32767;
}

// Use the shoe's own surface. Raise the forefoot to the heel, flatten
// the platform and fold the heel spike into the sole. Fade at the ankle
// on both sides of the seam between the shin and the foot.
export const flatSock = `if(inBed>.5 && j.x>=60 && j.x<=64 && j.x!=62 && p.y<.16){
      float foot=1.-smoothstep(.085,.16,p.y);
      float lift=${heelHeight};
      float arch=smoothstep(.018,.138,p.z);
      p.y=max(lift,p.y+foot*lift*arch);
      float ankle=sign(p.x)*.168;
      p.x=mix(ankle,p.x,1.-foot*.14);
      p.z*=1.-.14*foot;
    }else `;
