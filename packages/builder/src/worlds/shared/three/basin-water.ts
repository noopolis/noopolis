// Still water in an oval basin with walls and rows of seats round it, after the look of a harbour on a calm morning: brown
// and nearly black where the eye looks down into it, and near its level a mirror of walls, crowd, sky and hulls. What it
// mirrors is worked out from the shapes themselves, without a second picture. Hulls push small waves, and each stroke of an oar leaves a
// ring that fades. Metres in the basin's own frame: u and v along its axes, heights over the water.
import { BufferAttribute, BufferGeometry, FrontSide, GLSL3, Mesh, NoBlending, RawShaderMaterial, Vector4 } from "three";
import type { OwnDraw, OwnStage } from "./carved-stone.ts";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { lampFieldChunk, nightFrontChunk } from "./lamp-field.ts";
import { lightChunk } from "./light-chunks.ts";
import { skyFragmentChunk, skyVertexChunk } from "./shader-chunks.ts";
import { sunFragmentChunk, sunVertexChunk } from "./sun-chunks.ts";

export interface BasinShape {
  /** Corners of its triangles in the world at height 0, the world place of its middle, the world way of +u, and metres to a unit. */
  readonly sheet: Float32Array; readonly middle: readonly [x: number, y: number, z: number]; readonly along: readonly [x: number, z: number]; readonly unit: number;
  readonly half: readonly [a: number, b: number];
  /** Steps of the house round it from the wall out: metres out from the wall, height over the full water, and what lies up to there: 0 plaster, 1 marble wall, 2 rows of seats, 3 shade behind columns. */
  readonly steps: readonly (readonly [out: number, high: number, kind: 0 | 1 | 2 | 3])[];
}
/** A hull on the water: its middle, the way it heads, its speed, how far it is sunk, metres rowed, its paint. */
export interface BasinHull { readonly u: number; readonly v: number; readonly heading: number; readonly speed: number; readonly sunk: number; readonly rowed: number; readonly tone: readonly [number, number, number] }
export const HULLS = 8;

const vertex = `precision highp float;
in vec3 position;
uniform mat4 projectionMatrix;
uniform float waterLine;
${eyeDepthUniform}
${skyVertexChunk(true)}
${sunVertexChunk()}
void main(){
  vec3 world=vec3(position.x,waterLine,position.z);
  skyVertex(world);
  sunVertex(world);
  gl_Position=projectionMatrix*vec4(world,1.);
  ${eyeDepth}
}`;

const fragment = (steps: number): string => `precision highp float;
uniform vec3 daylightGain;
uniform float nightGlow;
uniform vec4 viewEye;
uniform vec2 viewAway;
uniform float viewTilt;
uniform float waterLine;
uniform vec4 basinAt;
uniform vec4 basinSize;
uniform vec4 basinSteps[${steps}];
uniform vec4 hullAt[${HULLS}];
uniform vec4 hullTone[${HULLS}];
uniform vec4 hullWay[${HULLS}];
uniform float basinClock;
uniform float basinCover;
uniform float basinDeep;
out vec4 fragColor;
${skyFragmentChunk(true)}
${lightChunk(true)}
${lampFieldChunk}
${nightFrontChunk}
${sunFragmentChunk()}
float hash2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash2(i),hash2(i+vec2(1.,0.)),f.x),mix(hash2(i+vec2(0.,1.)),hash2(i+1.),f.x),f.y);}
// The slope of a soft wave field: metres up a metre along.
vec2 slopeOf(vec2 p,float size){float e=.08;vec2 q=p/size;float a=noise2(q);return vec2(noise2(q+vec2(e,0.))-a,noise2(q+vec2(0.,e))-a)/e;}
float shown(float size,float pixel){return clamp(size/pixel*.5-.5,0.,1.);}
// How far along a ray from inside an oval its rim is.
float rimAt(vec2 p,vec2 r,vec2 half_){
  vec2 a=p/half_,b=r/half_;
  float A=dot(b,b),B=dot(a,b),C=dot(a,a)-1.;
  return (-B+sqrt(max(B*B-A*C,0.)))/max(A,1e-6);
}
// What the ray from p along r (level part and rise) meets in the house round the basin.
vec3 houseAlong(vec2 p,vec2 way,float rise,float blur,vec2 sun){
  float d=rimAt(p,way,basinSize.xy),low=rise*d;
  blur+=.012*d;
  vec2 q=p+way*d,n=normalize(q/(basinSize.xy*basinSize.xy));
  float pace=max(dot(way,n),.12),out0=0.,high0=-9.,round_=atan(q.y*basinSize.x,q.x*basinSize.y);
  vec3 ink=vec3(0.);float ndl=0.,at=low,o=0.,open=1.,found=0.;
  for(int i=0;i<${steps};i++){
    vec4 s=basinSteps[i];
    // Where the straight ray crosses this piece of the profile.
    float run=s.x-out0,up=s.y-high0,k=rise/pace,f0=high0-(low+k*out0),f1=s.y-(low+k*s.x);
    if(found<.5&&f1>=0.){
      float t=run>.01?clamp(f0/(f0-f1),0.,1.):0.;
      o=out0+run*t;at=run>.01?low+k*o:low+k*out0;found=1.;
      float along=round_*(basinSize.x+basinSize.y+2.*o)*.5;
      vec3 N=run>.01?normalize(vec3(-n.x*up,run,-n.y*up)):vec3(-n.x,0.,-n.y);
      ndl=max(N.x*sun.x+N.y*sunDir.y+N.z*sun.y,0.);
      if(s.z<.5){ink=vec3(.60,.47,.385);open=.8;}
      else if(s.z<1.5){
        // Slabs of marble in frames, a moulding under and over them.
        float bay=abs(fract(along/3.1)-.5)*3.1,frame=smoothstep(.10+blur,.03,abs(bay-1.25))*smoothstep(s.y-.45,s.y-.7,at)*smoothstep(1.1,1.35,at);
        ink=mix(vec3(.78,.735,.65),mix(vec3(.50,.19,.20),vec3(.70,.50,.19),step(.5,hash2(vec2(floor(along/3.1),3.)))),frame*.75);
        ink*=mix(1.,.72,smoothstep(.12+blur,.0,abs(at-(s.y-.35))));open=.9;
      }else if(s.z<2.5){
        // People on their rows, in the pale and the coloured wool of a Roman crowd, with stone between them.
        vec2 seat=vec2(along/.62,at/.47);
        float one=hash2(floor(seat)),two=hash2(floor(seat)+7.3),fine=clamp(1.-blur*2.2,0.,1.);
        vec3 wool=one<.55?vec3(.66,.60,.50):one<.72?vec3(.44,.30,.20):one<.84?vec3(.36,.15,.115):one<.93?vec3(.27,.29,.27):vec3(.60,.47,.19);
        wool=mix(wool,two<.5?vec3(.42,.27,.185):vec3(.13,.095,.075),step(.62,fract(seat.y))*.8);
        ink=mix(vec3(.47,.40,.325),mix(wool,vec3(.62,.58,.51),step(.86,two)),fine);
        ink*=mix(.86,.66+.42*smoothstep(0.,.5,fract(seat.y)),fine);open=.85;
      }else{ink=vec3(.30,.255,.205);open=.55;}
    }
    out0=s.x;high0=s.y;
  }
  if(found<.5){
    // Over the top edge: the sky, or the cloth that is drawn out over the seats.
    vec3 dir=normalize(vec3(way.x,rise,way.y));
    vec3 sky=mix(sunSkyTint,sunAmbient,.22)*mix(1.12,.92,smoothstep(.1,.9,dir.y))*mix(1.,.05,nightGlow);
    vec2 over=(p+way*(48./max(rise,.02)))/basinSize.xy;
    vec3 cloth=sunShadeWith(vec3(.74,.67,.55),.55,1.)*(.86+.14*sin(round_*80.));
    return mix(sky,cloth,basinCover*smoothstep(.96,1.02,length(over)));
  }
  // The other side of the house keeps the low sun from the lower rows.
  vec2 w=q+n*o;
  float wall=rimAt(w,normalize(sun+1e-5),basinSize.xy+basinSize.z),tall=basinSize.w-wall*sunDir.y/max(length(sun),1e-3);
  float lit=smoothstep(-1.5,1.5,at-tall)*(1.-.8*basinCover);
  return sunShadeWithN(ink*mix(.62,1.,open),ndl,lit,vec3(0.,.5,0.))*mix(1.,.55,(1.-lit)*.35);
}
// A hull in the mirror: its bands of paint from the water up, and the men over its side. The fourth number: how much of it there is.
vec4 hullAlong(int i,vec2 p,vec2 way,float rise,float blur,vec2 sun){
  vec4 h=hullAt[i];
  if(hullWay[i].w<.5)return vec4(0.);
  vec2 d=p-h.xy,a=vec2(dot(d,h.zw),dot(d,vec2(-h.w,h.z))),b=vec2(dot(way,h.zw),dot(way,vec2(-h.w,h.z))),half_=vec2(6.35,1.36);
  vec2 A=a/half_,B=b/half_;
  float k=dot(B,B),m=dot(A,B),c=dot(A,A)-1.,D=m*m-k*c;
  if(D<=0.)return vec4(0.);
  float t=(-m-sqrt(D))/k;
  if(t<0.){if(c<0.)t=0.;else return vec4(0.);}
  float high=rise*t+hullWay[i].y,x=a.x+b.x*t,soft_=blur+.02+.012*t,end_=abs(x)/6.35,rail=1.15+.55*pow(end_,3.);
  if(high>rail+1.5)return vec4(0.);
  vec3 c0=vec3(.105,.082,.066),white=vec3(.74,.68,.57),fleet=hullTone[i].rgb;
  vec3 ink=mix(c0,white,smoothstep(.13-soft_,.13+soft_,high));
  ink=mix(ink,fleet,smoothstep(.36-soft_,.36+soft_,high));
  ink=mix(ink,white,smoothstep(.84-soft_,.84+soft_,high));
  ink=mix(ink,vec3(.36,.11,.075),smoothstep(rail-.07-soft_,rail-.07+soft_,high));
  // Men on their benches: heads and shoulders over the side.
  float seat=abs(fract((x-2.12)/.95+.5)-.5)*.95,on=smoothstep(3.6,3.,abs(x+.2)),body=smoothstep(.24+soft_,.17,seat+.12*smoothstep(rail+.35,rail+.5,high))*smoothstep(rail+.78+soft_,rail+.70-soft_,high)*on;
  vec3 man=mix(vec3(.62,.55,.44),vec3(.42,.27,.185),smoothstep(rail+.36,rail+.46,high));
  // The round of the hull turns away at its outline, and small waves blur it.
  float there=mix(1.,body,smoothstep(rail-soft_,rail+soft_,high))*smoothstep(0.,.10+blur,D/k);
  ink=mix(ink,man,smoothstep(rail,rail+.05,high));
  vec2 n=normalize((A+B*t)/half_+1e-6),N=vec2(n.x*h.z-n.y*h.w,n.x*h.w+n.y*h.z);
  return vec4(sunShadeWithN(ink,max(dot(N,sun),0.),.85,vec3(0.,.4,0.)),there);
}
void main(){
  vec2 m=(skyWorld.xz-basinAt.xy)*2.4,p=vec2(dot(m,basinAt.zw),dot(m,vec2(-basinAt.w,basinAt.z)));
  vec3 V=normalize(viewEye.w>.5?viewEye.xyz-skyWorld:vec3(-viewAway.x*cos(viewTilt),sin(viewTilt),-viewAway.y*cos(viewTilt)));
  float pixel=max(length(dFdx(p)),length(dFdy(p))),c=basinClock,foam=0.,near_=9.;
  // A breath of air in a closed bowl, and what is left of old waves between the walls.
  vec2 s=slopeOf(p+vec2(c*.13,c*.05),1.9)*.0075+slopeOf(p*mat2(.8,.6,-.6,.8)+vec2(-c*.09,c*.11),.62)*.0060*shown(.5,pixel)+slopeOf(p*vec2(1.,1.4)+vec2(c*.16,-c*.12),.17)*.0045*shown(.16,pixel);
  for(int i=0;i<${HULLS};i++){
    vec4 h=hullAt[i];
    if(hullWay[i].w<.5)continue;
    vec2 d=p-h.xy,side=vec2(-h.w,h.z);
    float x=dot(d,h.zw),y=dot(d,side),v=hullWay[i].x,go=clamp(abs(v)/2.,0.,1.),sign_=v<0.?-1.:1.,back=6.2-x*sign_;
    if(abs(x)>26.||abs(y)>9.)continue;
    vec2 e=vec2(x/6.35,y/1.36);
    float off=(length(e)-1.)*mix(1.36,6.35,smoothstep(.0,1.,abs(e.x)))*.8;
    near_=min(near_,max(off,0.));
    if(go>.02&&back>-.6){
      // The bow parts the water: a low ridge on each side, a train of small waves inside it, and the smooth trail astern.
      float ay=abs(y),arm=ay-1.36*smoothstep(0.,3.4,back)-.20*max(back-2.,0.),fade=exp(-max(back,0.)*.10)*go,ridge=exp(-arm*arm*7.)*fade*smoothstep(-.6,.5,back);
      vec2 outward=side*sign(y);
      s+=outward*ridge*cos(arm*5.5)*.085+h.zw*sign_*exp(-max(arm,-arm)*.7)*fade*sin(back*3.1-c*.4)*.018;
      foam+=ridge*smoothstep(.45,.8,noise2(p*vec2(7.)+vec2(c*.6,0.)))*smoothstep(4.,.2,back)*.75;
      float trail=smoothstep(12.2,13.4,back)*exp(-(back-12.4)*.13)*exp(-y*y*.7)*go;
      s+=vec2(noise2(p*3.1+c*.4)-.5,noise2(p*3.1+9.-c*.4)-.5)*trail*.06;foam+=trail*smoothstep(.62,.85,noise2(p*5.))*.22;
    }
    // Along both sides each stroke leaves a ring that stands in the water, widens and dies away.
    if(go>.05){
      float path=x*sign_+hullWay[i].z*sign_,cell=(floor(path/.95)+.5)*.95,cx=(path-cell),cy=abs(y)-3.25,astern=1.-(cell-hullWay[i].z*sign_);
      if(astern>0.&&astern<17.){
        float age=astern/max(abs(v),.4),r=length(vec2(cx,cy)),wide=.16+age*.16,ring=exp(-pow((r-wide)*9.,2.))*exp(-age*.45)*go;
        vec2 away=(h.zw*sign_*cx+side*sign(y)*cy)/max(r,.05);
        s+=away*ring*sin((r-wide)*17.)*.16;
        foam+=smoothstep(.42,.05,r)*exp(-age*1.7)*smoothstep(.35,.75,noise2(p*11.+age))*.9*go;
      }
    }
    // Against the planks the water rises and falls.
    s+=normalize(h.zw*e.x/6.35+side*e.y/1.36+1e-6)*exp(-max(off,0.)*4.)*sin(off*16.-c*2.6)*.022;
  }
  vec3 N=normalize(vec3(-(s.x*basinAt.z-s.y*basinAt.w),1.,-(s.x*basinAt.w+s.y*basinAt.z))),R=reflect(-V,N);
  R.y=max(R.y,.012);
  vec2 way=vec2(dot(R.xz,basinAt.zw),dot(R.xz,vec2(-basinAt.w,basinAt.z))),sun=vec2(dot(sunDir.xz,basinAt.zw),dot(sunDir.xz,vec2(-basinAt.w,basinAt.z)));
  float level=max(length(way),1e-3),rise=R.y/level,facing=max(dot(N,V),0.);
  way/=level;
  // Waves too small for a pixel smear the mirror up and down.
  float blur=.05+.055*(1.-shown(.4,pixel))+pixel*.6;
  vec3 seen=houseAlong(p,way,rise,blur,sun);
  for(int i=0;i<${HULLS};i++){vec4 hull=hullAlong(i,p,way,rise,blur,sun);seen=mix(seen,hull.rgb,hull.a);}
  // The water itself: brown with the mortar's dust, its bed a guess of paler shapes where it is shallow or the eye looks down.
  float shadowVis=1.,through=exp(-basinDeep*(.75+.7*(1.-facing)));
  vec3 bed=vec3(.47,.40,.32)*(.8+.3*noise2(p*.7)),ink=mix(vec3(.17,.205,.175)*(.92+.16*noise2(p*.16+c*.01)),bed,through);
  sunBiasScale=1.4;
  vec3 body=sunShade(ink,vec3(0.,1.,0.),false,shadowVis);
  body*=mix(.55,1.,smoothstep(0.,.7,near_));
  float f=.022+.978*pow(1.-facing,5.);
  vec3 lit=mix(body,seen,clamp(f*1.2,0.,.93));
  // The sun's own glitter, on the slopes that face it.
  if(sunShadowParams.x>=-.5)lit+=sunColor*pow(max(dot(N,normalize(V+sunDir)),0.),900.)*1.5*shadowVis*(1.-nightGlow)*(1.-basinCover*.8);
  lit=mix(lit,sunShadeWith(vec3(.70,.69,.63),max(sunDir.y,0.),shadowVis),clamp(foam,0.,.7));
  fragColor=vec4(skyTint(nightFront(lit,ink,frontSpill(skyWorld,N),.6)),1.);
}`;

export class BasinWater implements OwnDraw {
  private readonly material: RawShaderMaterial; private readonly mesh: Mesh; private built = false; private asked = false; private wet = false;
  private readonly hulls = { at: this.rows(), tone: this.rows(), way: this.rows() };
  private rows(): Vector4[] { return Array.from({ length: HULLS }, () => new Vector4()); }

  constructor({ sheet, middle, along, unit, half, steps }: BasinShape) {
    const outer = steps.at(-1)!;
    this.material = new RawShaderMaterial({
      name: "BasinWater", vertexShader: vertex, fragmentShader: fragment(steps.length).replaceAll("*2.4,p=", `*${unit.toFixed(4)},p=`), glslVersion: GLSL3, side: FrontSide, blending: NoBlending,
      uniforms: {
        waterLine: { value: 0 }, basinAt: { value: new Vector4(middle[0], middle[2], ...along) }, basinSize: { value: new Vector4(...half, outer[0], outer[1]) },
        basinSteps: { value: steps.map((s) => new Vector4(...s, 0)) }, hullAt: { value: this.hulls.at }, hullTone: { value: this.hulls.tone }, hullWay: { value: this.hulls.way },
        basinClock: { value: 0 }, basinCover: { value: 0 }, basinDeep: { value: 0 },
      },
    });
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(sheet, 3));
    this.mesh = new Mesh(g, this.material);
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
  }

  /** Whether the program is linked, so that it can take the place of the plain water. */
  get ready(): boolean { return this.built; }

  /** The water from now on: its height in the world and its depth in metres (undefined: dry), the clock, how far the cloth is out, and what floats on it. */
  set(water: { readonly y: number; readonly deep: number } | undefined, clock: number, cover: number, hulls: readonly BasinHull[]): void {
    const u = this.material.uniforms;
    this.wet = !!water;
    if (!water) return;
    u["waterLine"]!.value = water.y; u["basinDeep"]!.value = water.deep; u["basinClock"]!.value = clock; u["basinCover"]!.value = cover;
    for (let i = 0; i < HULLS; i++) {
      const h = hulls[i];
      this.hulls.way[i]!.set(h?.speed ?? 0, h?.sunk ?? 0, h?.rowed ?? 0, h ? 1 : 0);
      if (h) { this.hulls.at[i]!.set(h.u, h.v, Math.cos(h.heading), Math.sin(h.heading)); this.hulls.tone[i]!.set(...h.tone, 0); }
    }
  }

  emit({ list, city, renderer, camera }: OwnStage): void {
    if (!this.asked) { this.asked = true; Object.assign(this.material.uniforms, city()); void renderer.compileAsync(this.mesh, camera).then(() => { this.built = true; }, () => { this.built = true; }); }
    if (!this.built || !this.wet) return;
    const night = !!this.material.uniforms["lampField"]?.value;
    if (!!this.material.defines["NIGHT_LAMPS"] !== night) { if (night) this.material.defines["NIGHT_LAMPS"] = 1; else delete this.material.defines["NIGHT_LAMPS"]; this.material.needsUpdate = true; }
    list.push(this.mesh);
  }

  dispose(): void { this.mesh.geometry.dispose(); this.material.dispose(); this.built = this.asked = false; }
}
