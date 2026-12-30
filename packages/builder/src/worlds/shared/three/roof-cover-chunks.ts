// Roof covers drawn by the scene shader on plain model triangles: clay pantiles, glazed black pantiles, slate, zinc
// with standing seams and bitumen, laid in courses up each plane. A roof vertex carries its cover and its plane's lay
// in its colour, two for each step over a channel's value (higher tags carry per-face finishes, with the way of their grain): the cover in red,
// the way the plane rises in green (256 steps round) and how steeply in blue (32 steps a unit). So a backdrop tile's
// roofs need no extra floats and no draw of their own, and every triangle of a plane lays its courses alike. The
// courses fade to the plain colour where they would shrink under a few pixels. Plain strings and numbers: no three.js
// import.

export const RoofCover = { none: 0, pantile: 1, glazed: 2, slate: 3, zinc: 4, bitumen: 5, quay: 6, tegula: 7 } as const;
export type RoofCoverId = (typeof RoofCover)[keyof typeof RoofCover];
/** A cover laid on a plane rising `gx` and `gz` a unit along x and z. */
export interface RoofLay { cover: RoofCoverId; gx: number; gz: number }

const TURN = 256, SLOPE = 32;

/** A roof vertex's colour channels (each 0 to 1) carrying its lay. */
export function roofInk([r, g, b]: readonly [number, number, number], { cover, gx, gz }: RoofLay): [number, number, number] {
  const way = (Math.round(Math.atan2(gz, gx) / (2 * Math.PI) * TURN) % TURN + TURN) % TURN;
  const steep = Math.min(255, Math.round(Math.hypot(gx, gz) * SLOPE));
  return [Math.min(1, r) + 2 * cover, Math.min(1, g) + 2 * way, Math.min(1, b) + 2 * steep];
}

/** A vertex's colour channels read back: its colour and, on a roof, its lay. */
export function readRoofInk([r, g, b]: readonly [number, number, number]): [[number, number, number], RoofLay | undefined] {
  if (r < 1.5) return [[r, g, b], undefined];
  const cover = Math.floor(r / 2) as RoofCoverId, way = Math.floor(g / 2), steep = Math.floor(b / 2), angle = way / TURN * 2 * Math.PI;
  if (cover > RoofCover.tegula) return [[r - 2 * cover, g - 2 * way, b - 2 * steep], undefined];
  return [[r - 2 * cover, g - 2 * way, b - 2 * steep], { cover, gx: Math.cos(angle) * steep / SLOPE, gz: Math.sin(angle) * steep / SLOPE }];
}

// Decoding in sceneInk (the vertex shader): `roofCover` higher tags for painted faces and 0 otherwise, `roofLay` the plane's rise along x and
// z per unit.
export const roofCoverInk = `flat out float roofCover;
flat out vec2 roofLay;
float roofInk(inout vec3 c){
  roofLay=vec2(0.);
  if(trafficPass || c.r<1.5) return 0.;
  vec3 k=floor(c*.5);
  c-=2.*k;
  float angle=k.y*${(2 * Math.PI / 256).toFixed(8)};
  roofLay=vec2(cos(angle),sin(angle))*k.z/${SLOPE}.;
  return k.x;
}`;

// Sizes in units (2.4 m): a course's height up the slope and a tile's width along it.
const g = (n: number): string => n.toFixed(4);
/** Green over red of a red pantile: over the second it stays clay in the Detailed look, under the first it has weathered. */
export const CLAY_HUE = [0.492, 0.512] as const;
const PANTILE = [0.125, 0.09], SLATE = [0.08, 0.105], SEAM = 0.2, STRIP = 0.42;

/** Amsterdam's roofs in the Detailed look (planarWater) as light as an air photo shows them. The palette of
 *  city-roof-covers.ts was half as bright: old bitumen lies grey and dusty and slate pales in the weather. The far blocks
 *  have no cover left (map-tile.ts), so the colour alone tells what a roof is. After dark a roof keeps its palette colour. */
export const cityRoofChunk = `uniform bool planarWater;
vec3 cityRoof(vec3 base){
  if(!planarWater)return base;
  float light=dot(base,vec3(.2126,.7152,.0722)), hue=base.g/max(base.r,.001);
  vec3 aired;
  // Few red roofs, and those pale and brown; most old clay has weathered. The palest red of the four stays clay.
  if(hue<.7)aired=mix(vec3(.385,.350,.328),vec3(.530,.360,.290),smoothstep(${CLAY_HUE.join(",")},hue))*light/.29;
  // Bitumen, from nearly new to old and grey, each house its own.
  else if(base.r>=base.b)aired=mix(base,vec3(light),.5)*(1.55+.4*abs(fract(dot(base,vec3(913.7,411.3,677.9)))*2.-1.));
  // Glazed tiles, slate and zinc, from dark to light.
  else aired=mix(base,vec3(light),.45)*mix(mix(2.4,1.8,smoothstep(.17,.25,light)),1.12,smoothstep(.3,.42,light));
  return mix(aired,base,clamp(nightGlow,0.,1.));
}`;

export const roofCoverChunk = `flat in float roofCover;
flat in vec2 roofLay;
${cityRoofChunk}
float roofHash(vec2 c){
  vec3 h=fract(vec3(c.xyx)*vec3(.1031,.1030,.0973));
  h+=dot(h,h.yzx+33.33);
  return fract((h.x+h.y)*h.z);
}
// Smooth noise between hashed corners.
float roofNoise(vec2 q){
  vec2 i=floor(q),f=fract(q),w=f*f*(3.-2.*f);
  return mix(mix(roofHash(i),roofHash(i+vec2(1.,0.)),w.x),mix(roofHash(i+vec2(0.,1.)),roofHash(i+1.),w.x),w.y);
}
#ifdef ROOF_PHOTOS
uniform sampler2D roofPhotoMap0;
uniform sampler2D roofPhotoMap1;
uniform sampler2D roofPhotoMap2;
uniform sampler2D roofPhotoMap3;
uniform sampler2D roofPhotoMap4;
uniform sampler2D roofPhotoMap5;
uniform vec4 roofPhotoFrames[6];
uniform float roofPhotoFades[6];
// Samples up to 6 whole-house roof photo tiles (each house belongs to exactly one tile inside its padded box,
// so no tile border ever cuts through a roof). Strictly gated off vertical walls (nY <= 0.22).
vec4 sampleRoofPhoto(vec3 p,float nY){
  if(nY<=.22)return vec4(0.);
  vec4 best=vec4(0.);
  vec2 ruv; vec4 s; float a;
  if(roofPhotoFades[0]>.001){ruv=(p.xz-roofPhotoFrames[0].xy)*roofPhotoFrames[0].zw;if(ruv.x>.001&&ruv.x<.999&&ruv.y>.001&&ruv.y<.999){s=texture(roofPhotoMap0,ruv);a=s.a*roofPhotoFades[0];if(a>best.a)best=vec4(s.rgb,a);}}
  if(roofPhotoFades[1]>.001){ruv=(p.xz-roofPhotoFrames[1].xy)*roofPhotoFrames[1].zw;if(ruv.x>.001&&ruv.x<.999&&ruv.y>.001&&ruv.y<.999){s=texture(roofPhotoMap1,ruv);a=s.a*roofPhotoFades[1];if(a>best.a)best=vec4(s.rgb,a);}}
  if(roofPhotoFades[2]>.001){ruv=(p.xz-roofPhotoFrames[2].xy)*roofPhotoFrames[2].zw;if(ruv.x>.001&&ruv.x<.999&&ruv.y>.001&&ruv.y<.999){s=texture(roofPhotoMap2,ruv);a=s.a*roofPhotoFades[2];if(a>best.a)best=vec4(s.rgb,a);}}
  if(roofPhotoFades[3]>.001){ruv=(p.xz-roofPhotoFrames[3].xy)*roofPhotoFrames[3].zw;if(ruv.x>.001&&ruv.x<.999&&ruv.y>.001&&ruv.y<.999){s=texture(roofPhotoMap3,ruv);a=s.a*roofPhotoFades[3];if(a>best.a)best=vec4(s.rgb,a);}}
  if(roofPhotoFades[4]>.001){ruv=(p.xz-roofPhotoFrames[4].xy)*roofPhotoFrames[4].zw;if(ruv.x>.001&&ruv.x<.999&&ruv.y>.001&&ruv.y<.999){s=texture(roofPhotoMap4,ruv);a=s.a*roofPhotoFades[4];if(a>best.a)best=vec4(s.rgb,a);}}
  if(roofPhotoFades[5]>.001){ruv=(p.xz-roofPhotoFrames[5].xy)*roofPhotoFrames[5].zw;if(ruv.x>.001&&ruv.x<.999&&ruv.y>.001&&ruv.y<.999){s=texture(roofPhotoMap5,ruv);a=s.a*roofPhotoFades[5];if(a>best.a)best=vec4(s.rgb,a);}}
  best.a*=smoothstep(.22,.34,nY);
  return best;
}
// Bilateral 8-tap two-ring local flat-roof mean (~1.5 m & ~3.0 m reach) to calm photo cloud stains smoothly
// near the camera (<40 m) without bleeding across party walls, skylights, or solar panels.
vec3 sampleRoofPhotoFlatMean(vec3 p,float nY,vec3 center){
  vec3 acc=center; float wSum=1.;
  vec2 offs[8]=vec2[8](
    vec2(.60,.24),vec2(-.60,-.24),vec2(-.24,.60),vec2(.24,-.60),
    vec2(1.15,-.48),vec2(-1.15,.48),vec2(.48,1.15),vec2(-.48,-1.15)
  );
  for(int i=0;i<8;i++){
    vec4 s=sampleRoofPhoto(vec3(p.x+offs[i].x,p.y,p.z+offs[i].y),nY);
    if(s.a>.65){
      vec3 d=s.rgb-center;
      float wt=exp(-dot(d,d)*18.);
      acc+=s.rgb*wt; wSum+=wt;
    }
  }
  return acc/wSum;
}
// Blends orthorectified, de-lit roof photo detail onto real roof planes in Detailed look (0 effect when inactive).
// The photo gives true roof colour and real large features (patches, moss, skylights); from ~100 m down to near
// (10-40 m), smoothly blends sharp procedural material detail (pantile courses, staggered slate shingles,
// standing-seam zinc, straight 1 m bitumen roll seams with repair patches, and organic fine gravel) in the colour
// of the photo, calming flat-roof photo clouds near the camera with zero grid blocks or specular glaze.
vec3 roofPhotoBlend(vec3 proc,vec3 base,vec3 p,float tilt,float nY,float cover,float near,float s,float t,float fs,float ft){
  float slopeGate=1.-smoothstep(3.2,4.2,tilt);
  if(slopeGate<=.001||nY<=.22)return proc;
  vec4 rp=sampleRoofPhoto(p,nY);
  float w=rp.a*slopeGate;
  if(w<=.001)return proc;
  vec3 photoCol=rp.rgb;
  float pxSize=max(fwidth(p.x),fwidth(p.z));
  float lum=dot(photoCol,vec3(.2126,.7152,.0722));
  bool isFlat=nY>.90||cover>=4.5;
  if(!isFlat){
    float steepBoost=mix(.65,1.,smoothstep(.15,.55,tilt));
    bool isClayPhoto=photoCol.r>photoCol.g*1.24&&photoCol.r>photoCol.b*1.38;
    bool isCopper=photoCol.g>photoCol.r*1.12&&photoCol.b>photoCol.r*1.04;
    bool isZinc=!isClayPhoto&&(abs(cover-4.)<.5||isCopper);
    if(isClayPhoto||(!isZinc&&cover<2.5)){
      // Clay & dark pantiles: curved Dutch S-tile flutes, sharp horizontal course head-laps & natural per-tile tone.
      float rowVis=(1.-smoothstep(.16,.68,fs/${g(PANTILE[0]!)}))*steepBoost;
      float colVis=(1.-smoothstep(.16,.68,ft/${g(PANTILE[1]!)}))*steepBoost;
      float cols=t/${g(PANTILE[1]!)}, u=fract(cols);
      float wave=sin(6.2832*u);
      float crown=smoothstep(-.45,.88,wave);
      float trough=1.-smoothstep(0.,.17,abs(u-.75));
      float rows=s/${g(PANTILE[0]!)}+.18*(.5+.5*wave), f=fract(rows);
      float headLap=smoothstep(0.,.17,f);
      float tileId=roofHash(vec2(floor(cols),floor(rows)));
      float fineVis=(1.-smoothstep(.008,.032,pxSize))*steepBoost;
      float grain=(roofNoise(vec2(s,t)*54.)-.5)*.06*fineVis;
      float pat=mix(1.,mix(.70,1.07,headLap),rowVis)*mix(1.,.93+.13*crown-.12*trough,colVis)*(1.+(tileId-.5)*.14*min(rowVis,colVis)+grain);
      photoCol*=pat;
      if(isClayPhoto){
        float warm=(tileId-.5)*.06*min(rowVis,colVis);
        photoCol*=vec3(1.+warm,1.,1.-warm);
      }
    } else if(isZinc){
      // Standing-seam zinc / copper: crisp narrow parallel raised seams & subtle horizontal cross-locks.
      float seamVis=(1.-smoothstep(.14,.62,ft/${g(SEAM)}))*steepBoost;
      float crossVis=(1.-smoothstep(.08,.36,fs/1.35))*steepBoost;
      float u=fract(t/${g(SEAM)}), cf=fract(s/1.35);
      float ribDark=1.-smoothstep(0.,.065,u);
      float ribLight=smoothstep(.055,.085,u)*(1.-smoothstep(.085,.13,u));
      float crossLap=1.-smoothstep(0.,.018,cf);
      float panVar=(roofHash(vec2(floor(t/${g(SEAM)}),3.))-.5)*.09*seamVis;
      photoCol*=(1.+(panVar-.22*ribDark+.09*ribLight)*seamVis)*(1.-.11*crossLap*crossVis);
    } else {
      // Natural matte slate: crisp staggered running-bond shingles, dark horizontal lap & vertical side gaps.
      float rowVis=(1.-smoothstep(.16,.68,fs/${g(SLATE[0]!)}))*steepBoost;
      float colVis=(1.-smoothstep(.16,.68,ft/${g(SLATE[1]!)}))*steepBoost;
      float rows=s/${g(SLATE[0]!)}, row=floor(rows), f=fract(rows);
      float cols=t/${g(SLATE[1]!)}+.5*mod(row,2.), u=fract(cols);
      float headLap=smoothstep(0.,.15,f);
      float sideGap=smoothstep(0.,.07,u)*(1.-smoothstep(.93,1.,u));
      float shId=roofHash(vec2(floor(cols),row));
      float fineVis=(1.-smoothstep(.008,.032,pxSize))*steepBoost;
      float cleft=(roofNoise(vec2(s*24.,t*64.))-.5)*.06*fineVis;
      float pat=mix(1.,mix(.66,1.06,headLap),rowVis)*mix(1.,mix(.74,1.03,sideGap),colVis)*(1.+(shId-.5)*.16*min(rowVis,colVis)+cleft);
      photoCol*=pat;
    }
  } else {
    // Flat roofs: weaken blurry photo clouds near the camera (<40 m) while keeping exact photo colour, then
    // overlay 1 m bitumen roll sheets with thin straight seams & repair patches, or isotropic fine organic gravel.
    vec2 fp=vec2(p.x*.914+p.z*.407,-p.x*.407+p.z*.914);
    float cloudCalm=1.-smoothstep(.018,.072,pxSize);
    vec3 meanCol=cloudCalm>.01?sampleRoofPhotoFlatMean(p,nY,photoCol):photoCol;
    float meanLum=dot(meanCol,vec3(.2126,.7152,.0722));
    float keepObj=smoothstep(.26,.48,abs(lum-meanLum)/max(meanLum,.04));
    photoCol=mix(photoCol,meanCol,cloudCalm*.86*(1.-keepObj));
    bool isSedum=meanCol.g>meanCol.r*1.12&&meanCol.g>meanCol.b*1.08;
    float nearSeam=1.-smoothstep(.016,.076,pxSize);
    float nearG1=1.-smoothstep(.014,.062,pxSize);
    float nearG2=1.-smoothstep(.006,.030,pxSize);
    float nearG3=1.-smoothstep(.002,.014,pxSize);
    vec2 g1=vec2(fp.x*.809+fp.y*.588,-fp.x*.588+fp.y*.809);
    vec2 g2=vec2(fp.x*.292+fp.y*.956,-fp.x*.956+fp.y*.292);
    if(isSedum){
      float veg=(roofNoise(fp*22.)-.5)*.16*nearG1+(roofNoise(g1*58.+vec2(3.1,7.4))-.5)*.14*nearG2;
      photoCol*=1.+veg;
    } else {
      float gravelW=smoothstep(.39,.48,meanLum);
      float stripU=fp.x/${g(STRIP)}, sv=fract(stripU), sid=floor(stripU);
      float crossV=fp.y/2.1+.5*mod(sid,2.), cv=fract(crossV);
      float fwU=fwidth(stripU)+1e-4, fwV=fwidth(crossV)+1e-4;
      float lapW=max(.026,fwU*1.25), crossW=max(.012,fwV*1.25);
      float lapDark=(1.-smoothstep(0.,lapW,sv))*clamp(.052/lapW,.35,1.);
      float lapLip=smoothstep(lapW*.85,lapW*1.45,sv)*(1.-smoothstep(lapW*1.45,lapW*2.2,sv))*clamp(.052/lapW,.25,1.);
      float crossDark=(1.-smoothstep(0.,crossW,cv))*clamp(.024/crossW,.35,1.);
      float stripVar=(roofHash(vec2(sid,floor(crossV)))-.5)*.055;
      // Occasional crisp torch-on bitumen repair patches with clean edges (independent of photo map pixels).
      vec2 pCell=floor(fp/1.45), pF=fract(fp/1.45);
      float inPatch=step(.84,roofHash(pCell+vec2(11.7,5.3)))*smoothstep(.08,.11,pF.x)*(1.-smoothstep(.88,.91,pF.x))*smoothstep(.12,.15,pF.y)*(1.-smoothstep(.82,.85,pF.y));
      float patchTone=(roofHash(pCell+vec2(3.1,9.7))>.5?-.075:.055)*inPatch;
      float bitG=(roofNoise(g1*86.+vec2(2.4,7.1))-.5)*.07*nearG2+(roofNoise(g2*180.+vec2(8.2,1.6))-.5)*.06*nearG3;
      float bitPat=1.+(stripVar-.22*lapDark+.06*lapLip-.11*crossDark+patchTone)*nearSeam+bitG;
      // Fine organic river gravel: 3 incommensurate rotated noise octaves (1-5 cm stones, zero square-block grid).
      float peb1=(roofNoise(fp*42.+vec2(1.3,4.7))-.5)*.12*nearG1;
      float peb2=(roofNoise(g1*98.+vec2(6.1,2.9))-.5)*.13*nearG2;
      float peb3=(roofNoise(g2*205.+vec2(3.7,8.3))-.5)*.11*nearG3;
      float gravPat=1.+peb1+peb2+peb3+(patchTone*.45-.05*lapDark)*nearSeam;
      photoCol*=mix(bitPat,gravPat,gravelW);
    }
  }
  photoCol*=mix(1.,.55,clamp(nightGlow,0.,1.));
  return mix(proc,photoCol,w);
}
// Keeps photo-textured roofs strictly matte (suppressing broad Fresnel sky reflections and specular glints from
// roofMaterialResponse across all covers so clay stays rich orange-brown, slate stays dark grey, and flat roofs
// have no blown white spots at 40-80 m oblique angles).
vec3 roofPhotoShade(vec3 baseShaded,vec3 matShaded,vec3 ink,vec3 p,float nY,float cover,float shadowVis){
  if(cover<.5||cover>5.5)return matShaded;
  float w=sampleRoofPhoto(p,nY).a;
  if(w<=.001)return matShaded;
  return mix(matShaded,baseShaded,w);
}
#else
vec3 roofPhotoBlend(vec3 proc,vec3 base,vec3 p,float tilt,float nY,float cover,float near,float s,float t,float fs,float ft){return proc;}
vec3 roofPhotoShade(vec3 baseShaded,vec3 matShaded,vec3 ink,vec3 p,float nY,float cover,float shadowVis){return matShaded;}
#endif
// A roof's colour at p: courses up the slope (s, along it) and tiles across it (t).
vec3 roofSurface(vec3 base,vec3 p,float cover,float nY){
  float tilt=length(roofLay);
  vec2 up=tilt>.01?roofLay/tilt:vec2(0.,1.), across=vec2(-up.y,up.x);
  float s=dot(p.xz,up)*sqrt(1.+tilt*tilt), t=dot(p.xz,across);
  float fs=fwidth(s)+1e-5, ft=fwidth(t)+1e-5;
  if(cover<5.5)base=cityRoof(base);
  if(cover<2.5){
    float cols=t/${g(PANTILE[1]!)}, u=fract(cols), roll=.5+.5*sin(6.2832*u);
    // Amsterdam's own clay (the Detailed look): the lower edge of each course waves with its tiles.
    bool dutchClay=planarWater&&cover<1.5;
    float rows=s/${g(PANTILE[0]!)}+(dutchClay?.22*roll:0.), row=floor(rows), f=fract(rows);
    float near=1.-smoothstep(.22,.6,max(fs/${g(PANTILE[0]!)},ft/${g(PANTILE[1]!)}));
    float lap=smoothstep(0.,.2,f);
    float vary=roofHash(vec2(floor(cols),row));
    float tone=mix(.78,1.,lap)*(.86+.22*roll)*(.93+.14*vary)/.95;
    if(cover>1.5) tone+=.18*pow(roll,8.)*lap-.03;
    if(dutchClay){
      base*=.88+.24*roofNoise(p.xz*1.3);
      tone=mix(.64,1.,lap)*(.93+.12*roll)*(.86+.28*vary)/.93;
    }
    return roofPhotoBlend(base*mix(1.,tone,near),base,p,tilt,nY,cover,near,s,t,fs,ft);
  }
  if(cover<3.5){
    float rows=s/${g(SLATE[0]!)}, row=floor(rows), cols=t/${g(SLATE[1]!)}+.5*mod(row,2.), f=fract(rows), u=fract(cols);
    float near=1.-smoothstep(.22,.6,max(fs/${g(SLATE[0]!)},ft/${g(SLATE[1]!)}));
    float joint=min(smoothstep(0.,.08,u)*(1.-smoothstep(.92,1.,u)),smoothstep(0.,.12,f));
    float vary=roofHash(vec2(floor(cols),row));
    float tone=mix(.7,1.,joint)*(.9+.2*vary)/.96;
    return roofPhotoBlend(mix(base,base*tone+vec3(0.,.004,.012)*vary,near),base,p,tilt,nY,cover,near,s,t,fs,ft);
  }
  if(cover<4.5){
    float panes=t/${g(SEAM)}, u=fract(panes);
    float near=1.-smoothstep(.2,.55,ft/${g(SEAM)});
    float seam=1.+.28*(1.-smoothstep(0.,.05,u))-.16*smoothstep(.93,1.,u);
    float vary=.95+.1*roofHash(vec2(floor(panes),3.));
    return roofPhotoBlend(base*mix(1.,seam*vary,near),base,p,tilt,nY,cover,near,s,t,fs,ft);
  }
  if(cover>5.5){
    // Weathered Dutch brick quay wall with lime mortar courses, vertical damp streaks, patchy green moss near
    // the waterline and dark wet algae right at the water edge (roofLay holds the outward normal).
    float nLen=length(roofLay);
    vec2 tang=nLen>.01?vec2(-roofLay.y,roofLay.x)/nLen:vec2(1.,0.);
    float along=dot(p.xz,tang), up=p.y;
    float bw=.095, bh=.032;
    float row=floor(up/bh), col=floor(along/bw+.5*mod(row,2.));
    float fu=fract(along/bw+.5*mod(row,2.)), fv=fract(up/bh);
    float fw=max(fwidth(along)/bw,fwidth(up)/bh)+1e-4;
    float nearBrick=1.-smoothstep(.22,.65,fw);
    float joint=min(smoothstep(0.,.07,fu)*(1.-smoothstep(.93,1.,fu)),smoothstep(0.,.14,fv)*(1.-smoothstep(.86,1.,fv)));
    float bVar=roofHash(vec2(col,row));
    vec3 quayBase=planarWater?vec3(.415,.375,.320):base;
    vec3 fired=planarWater
      ?quayBase*mix(vec3(.82,.80,.78),vec3(1.14,1.08,1.02),bVar)
      :quayBase*mix(vec3(.78,.72,.68),vec3(1.14,1.02,.92),bVar);
    vec3 mortar=planarWater
      ?mix(quayBase*.78,vec3(.52,.50,.46),.58)
      :mix(quayBase*.65,vec3(.44,.42,.38),.55);
    vec3 brickCol=mix(quayBase,mix(mortar,fired,joint),nearBrick);
    float macro=roofNoise(p.xz*.55);
    float patchN=roofNoise(p.xz*2.1+vec2(4.7,9.2));
    float streak=roofNoise(vec2(along*2.8,up*.55));
    float dampPatch=roofNoise(vec2(along*1.15+3.7,up*1.9));
    brickCol*=.84+.24*streak;
    // Organic patchy moss concentrated in the damp lower half above the canal waterline (-0.533), never a flat stripe.
    float waterBand=1.-smoothstep(-.54,-.10,up);
    float mossMask=smoothstep(.42,.74,dampPatch*.65+macro*.35)*waterBand;
    vec3 mossCol=mix(vec3(.20,.27,.13),vec3(.30,.38,.18),patchN);
    brickCol=mix(brickCol,mossCol,mossMask*.78);
    // Dark wet algae / water lap stain right at the waterline.
    float wetEdge=1.-smoothstep(-.62,-.42,up+(dampPatch-.5)*.06);
    brickCol*=mix(1.,.44,wetEdge);
    if(planarWater) brickCol*=1.-.16*smoothstep(.17,.22,up); // The shadow of the coping stone.
    return brickCol;
  }
  float strips=p.x/${g(STRIP)}, v=fract(strips);
  float near=1.-smoothstep(.2,.55,fwidth(strips));
  float blot=.95+.1*roofNoise(p.xz/.9)+.04*roofNoise(p.xz*9.)*near, seam=1.-.1*(1.-smoothstep(0.,.03,v));
  return roofPhotoBlend(base*mix(1.,blot*seam,near),base,p,tilt,nY,cover,near,s,t,fs,ft);
}`;
