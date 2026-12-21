// Roof covers drawn by the scene shader on plain model triangles: clay pantiles, glazed black pantiles, slate, zinc
// with standing seams and bitumen, laid in courses up each plane. A roof vertex carries its cover and its plane's lay
// in its colour, two for each step over a channel's value (higher tags carry per-face finishes): the cover in red,
// the way the plane rises in green (256 steps round) and how steeply in blue (32 steps a unit). So a backdrop tile's
// roofs need no extra floats and no draw of their own, and every triangle of a plane lays its courses alike. The
// courses fade to the plain colour where they would shrink under a few pixels. Plain strings and numbers: no three.js
// import.

export const RoofCover = { none: 0, pantile: 1, glazed: 2, slate: 3, zinc: 4, bitumen: 5 } as const;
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
  if (cover > RoofCover.bitumen) return [[r - 2 * cover, g, b], undefined];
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
const PANTILE = [0.125, 0.09], SLATE = [0.08, 0.105], SEAM = 0.2, STRIP = 0.42;

export const roofCoverChunk = `flat in float roofCover;
flat in vec2 roofLay;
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
// A roof's colour at p: courses up the slope (s, along it) and tiles across it (t).
vec3 roofSurface(vec3 base,vec3 p,float cover){
  float tilt=length(roofLay);
  vec2 up=tilt>.01?roofLay/tilt:vec2(0.,1.), across=vec2(-up.y,up.x);
  float s=dot(p.xz,up)*sqrt(1.+tilt*tilt), t=dot(p.xz,across);
  float fs=fwidth(s)+1e-5, ft=fwidth(t)+1e-5;
  if(cover<2.5){
    float rows=s/${g(PANTILE[0]!)}, cols=t/${g(PANTILE[1]!)}, row=floor(rows), f=fract(rows), u=fract(cols);
    float near=1.-smoothstep(.22,.6,max(fs/${g(PANTILE[0]!)},ft/${g(PANTILE[1]!)}));
    float roll=.5+.5*sin(6.2832*u), lap=smoothstep(0.,.2,f);
    float vary=roofHash(vec2(floor(cols),row));
    float tone=mix(.78,1.,lap)*(.86+.22*roll)*(.93+.14*vary)/.95;
    if(cover>1.5) tone+=.18*pow(roll,8.)*lap-.03;
    return base*mix(1.,tone,near);
  }
  if(cover<3.5){
    float rows=s/${g(SLATE[0]!)}, row=floor(rows), cols=t/${g(SLATE[1]!)}+.5*mod(row,2.), f=fract(rows), u=fract(cols);
    float near=1.-smoothstep(.22,.6,max(fs/${g(SLATE[0]!)},ft/${g(SLATE[1]!)}));
    float joint=min(smoothstep(0.,.08,u)*(1.-smoothstep(.92,1.,u)),smoothstep(0.,.12,f));
    float vary=roofHash(vec2(floor(cols),row));
    float tone=mix(.7,1.,joint)*(.9+.2*vary)/.96;
    return mix(base,base*tone+vec3(0.,.004,.012)*vary,near);
  }
  if(cover<4.5){
    float panes=t/${g(SEAM)}, u=fract(panes);
    float near=1.-smoothstep(.2,.55,ft/${g(SEAM)});
    float seam=1.+.28*(1.-smoothstep(0.,.05,u))-.16*smoothstep(.93,1.,u);
    float vary=.95+.1*roofHash(vec2(floor(panes),3.));
    return base*mix(1.,seam*vary,near);
  }
  float strips=p.x/${g(STRIP)}, v=fract(strips);
  float near=1.-smoothstep(.2,.55,fwidth(strips));
  float blot=.95+.1*roofNoise(p.xz/.9)+.04*roofNoise(p.xz*9.)*near, seam=1.-.1*(1.-smoothstep(0.,.03,v));
  return base*mix(1.,blot*seam,near);
}`;
