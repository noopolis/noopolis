// GLSL3 chunks for the fronts a street photo has shown (engines/street/layout/surveyed-fronts.ts), in the Detailed look.
// Such a wall carries the red bit in a city without red-light windows, and its parts in the high bits of its seed.
// Plain strings only: no three.js import.

/** Declares the parts, before the wall colour and surface chunks that read them. The ancient cities leave the window chunk
 *  out and keep the wall chunk, so what both use stands here. */
export const frontKindUniforms = `bool frontKnown=false,frontShops=false,frontArches=false,frontPanels=false,frontStone=false,frontPalace=false,frontRounds=false,frontHood=false;
float frontRise=1.; // How tall a unit of the wall's height is in the world.
`;

/** Reads them from the wall's code. */
export const frontKindChunk = `if(red&&facadeMode>1.5&&facadeMode<2.5){
    float parts=floor(seed/32.);red=false;frontKnown=true;
    frontShops=mod(parts,2.)>.5;frontArches=mod(floor(parts*.5),2.)>.5;frontPanels=mod(floor(parts*.25),2.)>.5;frontStone=parts>7.5;
    // Shops and arches together: a palace, whose base has the round windows.
    frontPalace=frontShops&&frontArches;
    if(frontPalace){frontRounds=mod(floor(seed/16.),2.)>.5;frontArches=frontPanels;frontShops=frontPanels=false;}
  }`;

/** Wide arches take two window columns each, and stay round over a ground floor of any height. */
export const frontArchChunk = `frontRise=clamp(fwidth(point.y)/max(fwidth(up),1e-6),.5,3.);
  if(frontArches&&!frontPalace&&k<.5&&bay<1.6){along*=.5;bay*=2.;}
  `;

/** The openings of the ground floor, and those of a palace: tall on the main floor, low under the cornice. */
export const frontWindowChunk = `if(frontPalace){
    hw=.21*bay;
    if(bay<1.4)hi=lo; // The short side of a part that stands out is a bare wall.
    else if(k<.5){hi=frontArches?1.38:1.2;lo=max(.3,hi-(frontArches?2.2:1.)/frontRise);arch=frontArches;}
    else if(k>1.5&&roof-y0<storey+1.1){lo=.42;hi=.86;hw=.18*bay;}
    else{lo=.14;hi=.98;arch=frontRounds&&k<1.5;frontHood=!arch;}
  }else if(frontKnown&&k<.5){
    if(frontShops){lo=.14;hi=1.4;hw=.43*bay;door=false;}
    if(frontArches){lo=frontStone?.02:.3;hi=1.52;hw=(frontStone?.42:.3)*bay;arch=true;door=false;}
    if(curtain){lo=.04;hi=1.56;hw=.4*bay;}
  }`;

/** The joints between the large panels of a slab: one at each floor, one every two window columns. */
export const frontWallChunk = `if(frontPanels){
    float joint=max(span(y,-.018,.018,wy)+span(y,h-.018,h+.018,wy),span(abs(fract(along*.5)-.5)*2.*bay,bay-.018,bay+.018,wx));
    detail*=1.-.34*min(joint,1.)*fine;
  }
  if(frontPalace){
    // Frames and mouldings are of the wall's own stone, and of light stone on a red wall.
    trim=sunShadeWith(mix(baseAlbedo,vec3(.86,.8,.68),baseAlbedo.r>1.2*baseAlbedo.g?.6:.3)*shade,sunFace,shadowVis)+wallAlbedo*spill;
    // Heights over a window are in world units here, so that a pediment has one shape on every floor.
    float wide=hw+.17,high=(y-hi)*frontRise,wh=wy*frontRise,drawn=shows?1.:0.,hood=frontHood?drawn:0.;
    if(frontStone&&k<.5){
      float course=up*frontRise/.21,row=floor(course),stone=along*bay/.5+.5*mod(row,2.);
      float joint=max(span(fract(course),0.,.14,wh/.21),span(fract(stone),0.,.06,wx/.5));
      detail*=mix(1.,(1.-.3*joint)*(.94+.12*rand(seed,row,floor(stone))),fine);
    }
    float around=arch?span(y,lo,1e3,wy)*clamp((hw+.11-length(vec2(x,frontRise*max(y-(hi-hw/frontRise),0.))))/wx+.5,0.,1.)
      :span(x,-hw-.09,hw+.09,wx)*span(y,lo-.04,hi+.07/frontRise,wy);
    float rake=.17+.27*(1.-abs(x)/wide),within=span(x,-wide,wide,wx);
    float gable=within*(span(high,.1,.17,wh)+span(high,max(rake-.08,.17),max(rake,.17),wh));
    detail*=1.-.3*fine*hood*(within*span(high,.02,.1,wh)+within*span(high,.17,max(rake-.08,.17),wh)*.6);
    detail=mix(detail,trim,min(1.,max(max(drawn*around,hood*gable),span(up,ground-.12/frontRise,ground,wy)))*fine);
  }`;