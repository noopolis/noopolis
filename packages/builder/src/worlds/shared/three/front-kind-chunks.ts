// GLSL3 chunks for the fronts a street photo has shown (engines/street/layout/surveyed-fronts.ts), in the Detailed look.
// Such a wall carries the red bit in a city without red-light windows, and its parts in the high bits of its seed.
// An old plaster house carries what is left of its stucco beside its colour (ancient-ink.ts STUCCO_OFFSET), so that the
// seed of its curtains and lit windows stays its own. Plain strings only: no three.js import.
import { FINISH_OFFSET, STUCCO_OFFSET } from "./ancient-ink.ts";
import { nightStuccoChunk } from "./lamp-field.ts";

/** A photographed window's share of its column and of the storey, by the number a front carries (surveyed-fronts.ts Pane):
 *  0 is the window of any front. */
const PANE_WIDE = [0, 0.27, 0.36, 0.45, 0.54, 0.64, 0.76, 0.92], PANE_HIGH = [0, 0.42, 0.55, 0.7];
const floats = (values: readonly number[]): string => values.map((v) => v.toFixed(2)).join(",");

/** Declares the parts, before the wall colour and surface chunks that read them. The ancient cities leave the window chunk
 *  out and keep the wall chunk, so what both use stands here. */
export const frontKindUniforms = `bool frontKnown=false,frontShops=false,frontArches=false,frontPanels=false,frontStone=false,frontPalace=false,frontRounds=false,frontHood=false;
bool oldFront=false,oldKept=false,oldStone=false,oldCornice=false,oldBands=false,oldBase=false;
vec4 oldHoods=vec4(0.); // Over the windows of the first, the second, the third floor and those above: none, flat, triangle, round.
float frontWide=0.,frontHigh=0.,frontPanes=0.; // The photo's window: its share of the column and of the storey, how its glass is divided.
bool frontRound=false,frontDark=false,frontBands=false,frontBrick=false,frontSeen=false; // Seen: a photo has shown what its wall is made of.
float frontRise=1.; // How tall a unit of the wall's height is in the world.
`;

/** The colour of a wall comes from the table of the houses, whatever its vertices say: a bare piece in the shade of a loggia
 *  carries how light it is where another carries its stucco. */
const SHADE_FROM = 8192, SHADE_PARTS = 64;
export const wallShade = (light: number): number => SHADE_FROM + Math.round(Math.min(1, light) * SHADE_PARTS);
/** The bare wall of a passage of cut stone, in units: the height of its foot of large rough stones, and the height and
 *  width of a stone over it. */
export const CUT = { foot: 0.5, high: 0.1375, wide: 0.42 } as const;
export const frontCutChunk = `if(style<.5&&facadeMode>1.5&&facadeMode<2.5&&finishKind>${STUCCO_OFFSET - FINISH_OFFSET + SHADE_FROM}.-.5)wallAlbedo*=(finishKind-${STUCCO_OFFSET - FINISH_OFFSET + SHADE_FROM}.)/${SHADE_PARTS}.;
  else if(style<.5&&!frontKnown&&facadeMode>1.5&&facadeMode<2.5&&finishKind>${STUCCO_OFFSET - FINISH_OFFSET + 4096}.-.5){
    bool rough=up<${CUT.foot};
    float high=rough?${CUT.foot / 2}:${CUT.high},wide=rough?.7:${CUT.wide},course=(rough?up:up-${CUT.foot})/high;
    float row=floor(course),stone=along*bay/wide+.5*mod(row,2.);
    float joint=max(span(fract(course),0.,.09,wy/high),.8*span(fract(stone),0.,.03,wx/wide));
    wallAlbedo=baseAlbedo*(rough?vec3(.75,.68,.59):vec3(.915,.88,.84))*(1.-.27*joint)*(.97+.05*rand(seed,row,floor(stone)));
    surfN=N;
  }
  `;

/** Reads them from the wall's code. */
export const frontKindChunk = `if(red&&facadeMode>1.5&&facadeMode<2.5){
    float parts=floor(seed/32.);red=false;frontKnown=true;
    frontShops=mod(parts,2.)>.5;frontArches=mod(floor(parts*.5),2.)>.5;frontPanels=mod(floor(parts*.25),2.)>.5;frontStone=parts>7.5;
    // Shops and arches together: a palace, whose base has the round windows.
    frontPalace=frontShops&&frontArches;
    float pane=frontPalace?0.:max(0.,finishKind-${STUCCO_OFFSET - FINISH_OFFSET}.);
    if(pane>.5){
      frontSeen=true;
      frontWide=float[8](${floats(PANE_WIDE)})[int(mod(pane,8.))];frontHigh=float[4](${floats(PANE_HIGH)})[int(mod(floor(pane/8.),4.))];
      frontPanes=mod(floor(pane/32.),8.);frontRound=mod(floor(pane/256.),2.)>.5;frontDark=mod(floor(pane/512.),2.)>.5;frontBands=mod(floor(pane/1024.),2.)>.5;frontBrick=mod(floor(pane/4096.),2.)>.5;
    }
    if(frontPalace){frontRounds=mod(floor(seed/16.),2.)>.5;frontArches=frontPanels;frontShops=frontPanels=false;}
  }
  if(stucco&&finishKind>${STUCCO_OFFSET - FINISH_OFFSET}.-.5){
    float left=finishKind-${STUCCO_OFFSET - FINISH_OFFSET}.,hoods=floor(left/32.);
    oldFront=true;oldKept=mod(left,2.)>.5;oldStone=mod(floor(left/2.),2.)>.5;
    oldCornice=mod(floor(left/8.),2.)>.5;oldBands=mod(floor(left/16.),2.)>.5;
    oldHoods=vec4(mod(hoods,4.),mod(floor(hoods/4.),4.),mod(floor(hoods/16.),4.),mod(hoods,64.)>.5?1.:0.);oldBase=left>2047.5;
  }`;

/** Wide arches take two window columns each, and stay round over a ground floor of any height. */
export const frontArchChunk = `frontRise=clamp(fwidth(point.y)/max(fwidth(up),1e-6),.5,3.);
  if(frontArches&&!frontPalace&&k<.5&&bay<1.6){along*=.5;bay*=2.;}
  `;

/** The openings of the ground floor, and those of a palace: tall on the main floor, low under the cornice. */
export const frontWindowChunk = `if(oldFront&&k>.5){lo=.24;hi=oldCornice?clamp(roof-y0-.4,.75,.98):.98;} // Leaves the height of a hood, or of the brackets, over it.
  if(oldFront&&k<.5&&style<1.5)door=mod(col+floor(5.*rand(seed,5.,92.)),5.)<.5; // One house door in five columns.
  if(frontPalace){
    hw=.21*bay;
    if(bay<1.4)hi=lo; // The short side of a part that stands out is a bare wall.
    else if(k<.5){hi=frontArches?1.38:1.2;lo=max(.3,hi-(frontArches?2.2:1.)/frontRise);arch=frontArches;}
    else if(k>1.5&&roof-y0<storey+1.1){lo=.42;hi=.86;hw=.18*bay;}
    else{lo=.14;hi=.98;arch=frontRounds&&k<1.5;frontHood=!arch;}
  }else if(frontKnown&&k<.5){
    if(frontShops){lo=.14;hi=1.4;hw=.43*bay;door=false;}
    if(frontArches){lo=frontStone?.02:.3;hi=1.52;hw=(frontStone?.42:.3)*bay;arch=true;door=false;}
    if(curtain){lo=.04;hi=1.56;hw=.4*bay;}
  }else if(frontKnown){
    if(frontWide>0.)hw=.5*frontWide*bay;
    if(frontHigh>0.){hi=min(1.06,.62+.5*frontHigh*storey);lo=hi-frontHigh*storey;}
    arch=frontRound;
  }`;

/** How the glass of a photographed window is divided: whole, by a middle post, by two posts and a crossbar, or by a crossbar alone. */
export const frontBarsChunk = `if(frontPanes>.5&&k>.5){
        float bar=lo+(hi-lo)*.67,cross=1.-span(y,bar-.022,bar+.022,wy),post=1.-span(x,-.022,.022,wx),posts=(1.-span(x,-hw/3.-.02,-hw/3.+.02,wx))*(1.-span(x,hw/3.-.02,hw/3.+.02,wx));
        bars=frontPanes<1.5?1.:frontPanes<2.5?post:frontPanes<3.5?posts*cross:cross;
      }`;
/** Frames of dark metal or dark paint. */
export const frontFrameChunk = `if(frontDark&&k>.5)trim*=.26;
  `;

/** The joints between the large panels of a slab: one at each floor, one every two window columns. */
export const frontWallChunk = `if(frontPanels){
    float joint=max(span(y,-.018,.018,wy)+span(y,h-.018,h+.018,wy),span(abs(fract(along*.5)-.5)*2.*bay,bay-.018,bay+.018,wx));
    detail*=1.-.34*min(joint,1.)*fine;
  }
  if(frontBands&&k>.5){
    float under=span(y,-.13/frontRise,-.05/frontRise,wy)+span(y,h-.13/frontRise,h-.05/frontRise,wy),band=span(y,-.05/frontRise,.06/frontRise,wy)+span(y,h-.05/frontRise,h,wy);
    detail=mix(detail*(1.-.32*min(under,1.)*fine),color*1.1+wallAlbedo*spill,min(band,1.)*fine*(1.-window));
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
/** The stucco of an old house whose photo is known, in place of the same frames and hoods on every front: a hood of its
 *  own kind on each floor, bands, a ground floor cut like large stones, brackets under a heavy cornice. Where it was
 *  taken off, the plaster is plain. */
export const frontStuccoChunk = `if(oldFront){
    stucco=false;
    vec3 orn=sunShadeWith(mix(wallAlbedo,vec3(.94,.91,.85)*shade,baseAlbedo.r>1.42*baseAlbedo.g?.62:.24),sunFace,shadowVis);${nightStuccoChunk}
    float wh=wy*frontRise,drawn=oldKept&&shows&&!door?1.:0.,hood=k<.5?0.:k<1.5?oldHoods.x:k<2.5?oldHoods.y:k<3.5?oldHoods.z:oldHoods.w;
    float wide=min(hw+.16,.46*bay),high=(y-hi)*frontRise,part=abs(x)/wide,within=span(x,-wide,wide,wx)*drawn*min(hood,1.);
    if(oldCornice&&(roof-y0-hi)*frontRise<.6)hood=within=0.; // The brackets take the room over the top windows.
    // A flat slab on two consoles; a triangle or a round piece stands on the slab, its field in the shade.
    float rise=hood>2.5?.15*(1.-part*part):hood>1.5?.17*(1.-part):0.,top=.17+rise;
    float slab=within*max(span(high,.11,.17,wh),rise>0.?span(high,max(top-.07,.11),top,wh):0.);
    float console=drawn*min(hood,1.)*span(abs(x),hw+.02,min(hw+.1,.43*bay),wx)*span(high,-.12,.11,wh);
    detail*=1.-fine*within*(.5*span(high,.02,.11,wh)+(rise>0.?.34*span(high,.17,max(top-.07,.17),wh):0.));
    detail*=1.-.2*fine*within*span(high,top,top+.03,wh);
    float o=max(slab,max(console,drawn*span(x,-hw-.06,hw+.06,wx)*span(y,lo-.03,hi+.05/frontRise,wy)));
    // Bands: a ledge at each floor with its shadow under it. The one over the ground floor stays on every front.
    float ledge=span(up,ground-.09/frontRise,ground+.02,wy);
    if(oldBands&&k>1.5)ledge=max(ledge,span(y,0.,.055/frontRise,wy));
    float under=span(up,ground-.15/frontRise,ground-.09/frontRise,wy);
    if(oldBands&&k>.5&&y0+h+.3<roof)under=max(under,span(y,h-.05/frontRise,h,wy));
    detail*=1.-.3*under*fine;
    if(oldBase&&k<.5)detail=orn;
    // A foot of darker stone, with a ledge that holds its light.
    if(k<.5)detail*=1.-fine*(.24*span(up,0.,.25/frontRise,wh/frontRise)-.1*span(up,.22/frontRise,.25/frontRise,wh/frontRise));
    if(oldStone&&k<.5){
      float course=up*frontRise/.2,row=floor(course),stone=along*bay/.46+.5*mod(row,2.);
      float joint=max(span(fract(course),0.,.13,wh/.2),.7*span(fract(stone),0.,.05,wx/.46));
      detail*=mix(1.,(1.-.36*joint)*(.95+.1*rand(seed,row,floor(stone))),fine);
    }
    // The cornice hangs over the wall (three/city-backdrop-altbau.ts): brackets under it, and its shadow on the wall.
    float below=(roof-up)*frontRise;
    if(oldCornice){
      float bracket=span(fract(along*bay/.24),.3,.68,wx/.24)*span(below,.2,.36,wh);
      detail*=1.-fine*(.45*span(below,.14,.36,wh)*(1.-bracket)+.16*span(below,.36,.5,wh));
      o=max(o,max(bracket,span(below,.5,.55,wh)));
    }else detail*=1.-.2*fine*span(below,.14,.2,wh);
    detail=mix(detail,orn,max(o,ledge)*fine);
  }
  `;
