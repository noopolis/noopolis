// Roof covers drawn by the scene shader on plain model triangles: clay pantiles, glazed black pantiles, slate, zinc
// with standing seams and bitumen, laid in courses up each plane. A roof vertex carries its cover and its plane's lay
// in its colour, two for each step over a channel's value (higher tags carry per-face finishes): the cover in red,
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
  if (cover > RoofCover.tegula) return [[r - 2 * cover, g, b], undefined];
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
uniform sampler2D roofPhotoMap0;
uniform sampler2D roofPhotoMap1;
uniform sampler2D roofPhotoMap2;
uniform sampler2D roofPhotoMap3;
uniform sampler2D roofPhotoMap4;
uniform sampler2D roofPhotoMap5;
uniform vec4 roofPhotoFrames[6];
uniform float roofPhotoFades[6];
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
// Samples up to 6 whole-house roof photo tiles (each house belongs to exactly one tile inside its padded box,
// so no tile border ever cuts through a roof). Strictly gated off vertical walls (nY <= 0.24).
vec4 sampleRoofPhoto(vec3 p,float nY){
  if(nY<=.24)return vec4(0.);
  vec4 best=vec4(0.);
  vec2 ruv; vec4 s; float a;
  if(roofPhotoFades[0]>.001){ruv=(p.xz-roofPhotoFrames[0].xy)*roofPhotoFrames[0].zw;if(ruv.x>.001&&ruv.x<.999&&ruv.y>.001&&ruv.y<.999){s=texture(roofPhotoMap0,ruv);a=s.a*roofPhotoFades[0];if(a>best.a)best=vec4(s.rgb,a);}}
  if(roofPhotoFades[1]>.001){ruv=(p.xz-roofPhotoFrames[1].xy)*roofPhotoFrames[1].zw;if(ruv.x>.001&&ruv.x<.999&&ruv.y>.001&&ruv.y<.999){s=texture(roofPhotoMap1,ruv);a=s.a*roofPhotoFades[1];if(a>best.a)best=vec4(s.rgb,a);}}
  if(roofPhotoFades[2]>.001){ruv=(p.xz-roofPhotoFrames[2].xy)*roofPhotoFrames[2].zw;if(ruv.x>.001&&ruv.x<.999&&ruv.y>.001&&ruv.y<.999){s=texture(roofPhotoMap2,ruv);a=s.a*roofPhotoFades[2];if(a>best.a)best=vec4(s.rgb,a);}}
  if(roofPhotoFades[3]>.001){ruv=(p.xz-roofPhotoFrames[3].xy)*roofPhotoFrames[3].zw;if(ruv.x>.001&&ruv.x<.999&&ruv.y>.001&&ruv.y<.999){s=texture(roofPhotoMap3,ruv);a=s.a*roofPhotoFades[3];if(a>best.a)best=vec4(s.rgb,a);}}
  if(roofPhotoFades[4]>.001){ruv=(p.xz-roofPhotoFrames[4].xy)*roofPhotoFrames[4].zw;if(ruv.x>.001&&ruv.x<.999&&ruv.y>.001&&ruv.y<.999){s=texture(roofPhotoMap4,ruv);a=s.a*roofPhotoFades[4];if(a>best.a)best=vec4(s.rgb,a);}}
  if(roofPhotoFades[5]>.001){ruv=(p.xz-roofPhotoFrames[5].xy)*roofPhotoFrames[5].zw;if(ruv.x>.001&&ruv.x<.999&&ruv.y>.001&&ruv.y<.999){s=texture(roofPhotoMap5,ruv);a=s.a*roofPhotoFades[5];if(a>best.a)best=vec4(s.rgb,a);}}
  best.a*=smoothstep(.24,.44,nY);
  return best;
}
// Blends orthorectified, de-lit roof photo detail onto real roof planes in Detailed look (0 effect when inactive).
// At close range (60-80 m), mixes zero-mean slope-aligned tile courses, slate joints, zinc seams, and flat granule grain
// so steep slopes show clear rows of tiles and flat roofs show crisp matte texture without enlarging the 2048 texture.
vec3 roofPhotoBlend(vec3 proc,vec3 base,vec3 p,float tilt,float nY,float cover,float near,float s,float t,float fs,float ft){
  float slopeGate=1.-smoothstep(2.6,3.6,tilt);
  if(slopeGate<=.001||nY<=.24)return proc;
  vec4 rp=sampleRoofPhoto(p,nY);
  float w=rp.a*slopeGate;
  if(w<=.001)return proc;
  vec3 photoCol=rp.rgb;
  if(cover<4.5){
    // Steep pitched roofs (pantile, glazed, slate, zinc): crisp zero-mean tile/slate rows and seams at 60 m and 80 m angle.
    vec3 micro=clamp(proc/max(base,vec3(.06)),.70,1.30);
    float steepBoost=mix(.55,1.,smoothstep(.20,.75,tilt));
    photoCol*=mix(vec3(1.),micro,mix(.26,.88,near)*steepBoost);
    if(cover<2.5){
      float rowVis=(1.-smoothstep(.36,.95,fs/${g(PANTILE[0]!)}))*steepBoost*(1.-near*.65);
      photoCol*=1.+.13*sin(s/${g(PANTILE[0]!)}*6.2832)*rowVis;
    } else if(cover<3.5){
      float rowVis=(1.-smoothstep(.36,.95,fs/${g(SLATE[0]!)}))*steepBoost*(1.-near*.65);
      photoCol*=1.+.10*sin(s/${g(SLATE[0]!)}*6.2832)*rowVis;
    } else {
      float seamVis=(1.-smoothstep(.32,.88,ft/${g(SEAM)}))*steepBoost*(1.-near*.65);
      photoCol*=1.+.10*sin(t/${g(SEAM)}*6.2832)*seamVis;
    }
  } else {
    // Flat roofs (bitumen/gravel): bandwidth-limited matte granule & felt-roll seam micro-grain (crisp at 60-80 m, shimmer-free at 150 m).
    float pxSize=max(fwidth(p.x),fwidth(p.z));
    float nearG1=1.-smoothstep(.022,.058,pxSize), nearG2=1.-smoothstep(.010,.038,pxSize);
    float g1=roofNoise(p.xz*19.)-0.5, g2=roofNoise(p.xz*43.+vec2(3.1,7.4))-0.5;
    float grain=1.+g1*.15*nearG1+g2*.11*nearG2;
    vec3 micro=clamp(proc/max(base,vec3(.06)),.86,1.14);
    photoCol*=mix(vec3(1.),micro,.35)*grain;
  }
  photoCol*=mix(1.,.55,clamp(nightGlow,0.,1.));
  return mix(proc,photoCol,w);
}
// Suppresses wet-glass broad specular/Fresnel smears from roofMaterialResponse on photo-textured roofs (preserving crisp
// matte clay/slate tiles and flat surfaces at oblique 80 m angles) and restores sunlit reflectance strictly on neutral
// zinc (cover 4) and glass skylights (cover 5, low chroma) above 0.76, never on clay tiles.
vec3 roofPhotoShade(vec3 baseShaded,vec3 matShaded,vec3 ink,vec3 p,float nY,float cover,float shadowVis){
  if(cover<.5||cover>5.5)return matShaded;
  float w=sampleRoofPhoto(p,nY).a;
  if(w<=.001)return matShaded;
  vec3 outCol=mix(matShaded,baseShaded,w);
  if(cover>3.5){
    float lo=min(ink.r,min(ink.g,ink.b)), hiC=max(ink.r,max(ink.g,ink.b));
    if(lo>.76&&(hiC-lo)<.14) outCol+=max(ink-vec3(.76),vec3(0.))*4.2*(.20+.80*shadowVis)*(1.-clamp(nightGlow,0.,1.))*w;
  }
  return outCol;
}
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
