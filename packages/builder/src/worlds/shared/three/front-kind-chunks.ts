// GLSL3 chunks for the fronts a street photo has shown (engines/street/layout/surveyed-fronts.ts), in the Detailed look.
// Such a wall carries the red bit in a city without red-light windows, and its parts in the high bits of its seed.
// Plain strings only: no three.js import.

/** Declares the parts, before the wall colour and surface chunks that read them. */
export const frontKindUniforms = `bool frontKnown=false,frontShops=false,frontArches=false,frontPanels=false,frontStone=false;
float frontRise=1.; // How tall a unit of the wall's height is in the world.
`;

/** Reads them from the wall's code. */
export const frontKindChunk = `if(red&&facadeMode>1.5&&facadeMode<2.5){
    float parts=floor(seed/32.);red=false;frontKnown=true;
    frontShops=mod(parts,2.)>.5;frontArches=mod(floor(parts*.5),2.)>.5;frontPanels=mod(floor(parts*.25),2.)>.5;frontStone=parts>7.5;
  }`;

/** Wide arches take two window columns each, and stay round over a ground floor of any height. */
export const frontArchChunk = `frontRise=clamp(fwidth(point.y)/max(fwidth(up),1e-6),.5,3.);
  if(frontArches&&k<.5&&bay<1.6){along*=.5;bay*=2.;}
  `;

/** The openings of the ground floor. */
export const frontWindowChunk = `if(frontKnown&&k<.5){
    if(frontShops){lo=.14;hi=1.4;hw=.43*bay;door=false;}
    if(frontArches){lo=frontStone?.02:.3;hi=1.52;hw=(frontStone?.42:.3)*bay;arch=true;door=false;}
    if(curtain){lo=.04;hi=1.56;hw=.4*bay;}
  }`;

/** The joints between the large panels of a slab: one at each floor, one every two window columns. */
export const frontWallChunk = `if(frontPanels){
    float joint=max(span(y,-.018,.018,wy)+span(y,h-.018,h+.018,wy),span(abs(fract(along*.5)-.5)*2.*bay,bay-.018,bay+.018,wx));
    detail*=1.-.34*min(joint,1.)*fine;
  }`;
