// The ground of a real map drawn by the shader: each flat ground vertex carries its surface (clinker, asphalt, tiles,
// grass, water...) and the direction it is laid in, and the fragment shader draws the bricks, joints, grain and
// ripples from the world position, so the pattern runs on across tiles and pieces. Ground
// draws first, layer by layer (scene-renderer.ts), so surfaces meet without fighting for depth. A ground vertex has
// seven floats: position, colour, surface (its code plus the laying angle over pi as the fraction). No three.js here.

import { ancientGroundChunk, ancientUniforms, romeGroundChunk, romeGroundState } from "./ancient-ground-chunks.ts"; import { pompeiiGroundChunk } from "./pompeii-chunks.ts";
import { brickSize, groundDetailChunk } from "./ground-detail-chunks.ts"; import { fallenLeavesChunk, lawnChunk, pitEarthChunk, woodsChunk } from "./fallen-leaves.ts";
import { groundGlowChunk, groundLampChunk, groundWarmChunk, lampFieldChunk } from "./lamp-field.ts";
import { lightChunk } from "./light-chunks.ts";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { skyFragmentChunk, skyVertexChunk } from "./shader-chunks.ts";
import { pavingChunk, streetUniforms } from "./street-chunks.ts";
import { sunFragmentChunk, sunVertexChunk } from "./sun-chunks.ts";
import { canalChunk, waterChunk } from "./water-chunks.ts";

export const groundFloats = 7;
export const groundLayout = [["position", 3], ["color", 3], ["surface", 1]] as const;
// On terrain, negative surface values encode partial water coverage. The
// tint interpolates in the mesh, and the reflection must fade with it.
export const terrainGroundFloats = 10;
export const terrainGroundLayout = [["position", 3], ["color", 3], ["surface", 1], ["normal", 3]] as const;

// What a surface is made of. The order is the shader's.
export const Surface = {
  plain: 0, water: 1, grass: 2, bed: 3, woods: 4, gravel: 5, setts: 6, clinker: 7, asphalt: 8, cycle: 9, tiles: 10,
  kerb: 11, coping: 12, planks: 13, slabs: 14, pit: 15, paint: 16, steel: 17, basalt: 18, ashlar: 19,
  vereda: 20, adoquines: 21, ruttedBasalt: 22, stationSlabs: 23,
} as const;
export type SurfaceId = (typeof Surface)[keyof typeof Surface];

/** The surface float of a ground vertex: its code, and the angle (radians) its bricks or planks run along. */
export function surfaceOf(surface: SurfaceId, angle = 0): number {
  const turn = ((angle % Math.PI) + Math.PI) % Math.PI / Math.PI;
  return surface + Math.min(0.999, turn);
}

// Basalt is isotropic. Its angle slot can carry a signed offset, in multiples of the wheel gauge.
export const ruttedBasalt = (across: number): number => Surface.ruttedBasalt + .5 + Math.max(-.499, Math.min(.499, across / 16));

const buildGroundVertex = (withNormals: boolean): string => `precision highp float;
in vec3 position;
in vec3 color;
in float surface;${withNormals ? "\nin vec3 normal;" : ""}
uniform mat4 projectionMatrix; uniform mat4 modelMatrix; ${eyeDepthUniform}
out vec3 albedo;
out vec3 world;${withNormals ? "\nout vec3 vNormal;\nout float waterCoverage;" : ""}
out float wheelOffset;
flat out float code;
flat out vec2 grain;
${skyVertexChunk(true)}
${sunVertexChunk()}
void main(){
  code=floor(surface);${withNormals ? `
  waterCoverage=code==1.?1.:0.;
  if(surface<0.){code=2.;waterCoverage=-surface;}` : ""}
  float angle=fract(surface)*3.14159265;
  grain=vec2(cos(angle),sin(angle));
  wheelOffset=16.;
  if(code==${Surface.ruttedBasalt}.){
    code=${Surface.basalt}.;
    wheelOffset=(fract(surface)-.5)*16.;
    grain=vec2(1.,0.);
  }
  albedo=color; world=position;${withNormals ? "\n  vNormal=normal;" : ""}
  skyVertex(position);
  sunVertex(position);
  gl_Position=projectionMatrix*modelMatrix*vec4(position,1.); ${eyeDepth}
}`;

export const groundVertexShader = buildGroundVertex(false);
export const groundTerrainVertexShader = buildGroundVertex(true);

// Sizes in units (2.4 m), drawn somewhat over life size so they read from the street view: clinker 40 x 20 cm,
// sidewalk tiles 43 cm, setts 26 cm, kerb stones a metre.
function buildGroundFragmentShader(withNormals: boolean, detailed: boolean): string {
  const brick = brickSize(detailed);
  return `precision highp float;
in vec3 albedo;
in vec3 world;${withNormals ? "\nin vec3 vNormal;\nin float waterCoverage;" : ""}
in float wheelOffset;
flat in float code;
flat in vec2 grain;
uniform vec3 daylightGain;
uniform float nightGlow,quayGreen,seasonGreen;
uniform vec2 viewAway;
uniform float viewTilt;
out vec4 fragColor;
${skyFragmentChunk(true)}
${lightChunk(true)}${detailed ? "\n" + lampFieldChunk : ""}
${sunFragmentChunk()}
${detailed ? groundDetailChunk : ""}
float hash(vec2 p){
  uvec2 q=uvec2(ivec2(floor(p))+ivec2(1<<20));
  uint h=q.x*1597334677u^q.y*3812015801u;
  h*=747796405u;h^=h>>16u;h*=2246822519u;h^=h>>13u;
  return float(h&65535u)/65535.;
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
// A joint of half width j around the edges of a cell, d being the distance to the nearest edge, a pixel wide w.
float joint(float d,float j,float w){return 1.-smoothstep(j-.5*w,j+.5*w,d);}
// Bricks (cells s wide, s*r long) in stretcher bond along x: the brick's id and the distance to its edge.
vec3 bond(vec2 p,float s,float r){
  vec2 q=p/vec2(s*r,s);
  q.x+=.5*mod(floor(q.y),2.);
  vec2 f=fract(q),id=floor(q);
  return vec3(id,min(min(f.x,1.-f.x)*s*r,min(f.y,1.-f.y)*s));
}
// Herringbone of 2:1 bricks w wide, square to the axes: the brick's id and the distance to its edge.
vec3 herring(vec2 p,float w){
  vec2 q=p/w,c=floor(q),f=q-c;
  float m=mod(c.x-c.y,4.);
  vec2 l,size,id;
  if(m<.5){l=f;size=vec2(2,1);id=c;}
  else if(m<1.5){l=f+vec2(1,0);size=vec2(2,1);id=c-vec2(1,0);}
  else if(m<2.5){l=f+vec2(0,1);size=vec2(1,2);id=c-vec2(0,1)+.5;}
  else{l=f;size=vec2(1,2);id=c+.5;}
  vec2 e=min(l,size-l);
  return vec3(id,min(e.x,e.y)*w);
}
// Irregular polygonal stone paving (Voronoi basoli): cell id and distance to nearest stone edge.
vec3 basoli(vec2 p,float s){
  vec2 q=p/s,g=floor(q),f=fract(q);
  float d1=8.,d2=8.;vec2 id=g;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 b=vec2(float(i),float(j)),cell=g+b;
    vec2 jitter=.16+.68*vec2(hash(cell*1.31+4.1),hash(cell*2.17+9.7));
    vec2 r=b+jitter-f;
    float d=dot(r,r);
    if(d<d1){d2=d1;d1=d;id=cell;}
    else if(d<d2){d2=d;}
  }
  return vec3(id,(sqrt(d2)-sqrt(d1))*.5*s);
}${detailed ? fallenLeavesChunk + pitEarthChunk + lawnChunk + woodsChunk : ""}
// How a pattern of cells this big fades into its average as the pixel grows.
float sharp(float cell,float pixel){return 1.-smoothstep(.25*cell,.9*cell,pixel);}
${streetUniforms}
${ancientUniforms}${detailed ? romeGroundState : ""}
#ifndef MODERN_ONLY
${ancientGroundChunk}${detailed ? romeGroundChunk + pompeiiGroundChunk : ""}
#endif
#ifndef ANCIENT_ONLY
${pavingChunk}
#endif
${waterChunk}
${canalChunk}
// What the water at p mirrors of the lamp heads and accent windows on its banks.
const float RIPPLE=.38;
// The eye's way along the ground (away) and its tilt over the water reach p as the view's own on an axis camera; a
// perspective eye looks at each point along its own ray.
vec2 mirrored(vec2 p,float px,float y){
  vec2 away=viewAway;
  float tilt=viewTilt;
  if(viewEye.w>.5){
    vec2 d=p-viewEye.xz;
    float reach=max(length(d),1e-3);
    away=d/reach;
    tilt=atan(viewEye.y-y,reach);
  }
  vec2 side=vec2(-away.y,away.x);
  float along=dot(p,away),across=dot(p,side),fine=sharp(.14,px);
  float nearest=1./tan(min(tilt+RIPPLE,1.5)),farthest=1./tan(max(tilt-RIPPLE,.08));
  vec2 glint=vec2(0.);
  for(int i=0;i<7;i++){
    // A run (horizontal distance per unit of height) along the streak, jittered by the waves.
    float t=(float(i)+mix(.5,noise(vec2(along*4.+float(i)*7.31,across*2.)),fine))/7.;
    float run=mix(nearest,farthest,t),slope=(atan(1.,run)-tilt)/RIPPLE;
    vec2 at=p+side*(noise(vec2(along*2.5+float(i),across*.6))-.5)*.25*fine;
    vec2 s=vec2(sourcesAt(at+away*run*lightSources.x).x,sourcesAt(at+away*run*lightSources.y).y);
    glint=max(glint,s*(1.-.6*slope*slope));
  }
  float bands=mix(.55,smoothstep(.35,.7,noise(vec2(along*5.,across*3.))),fine);
  return smoothstep(.3,.9,glint)*bands*.6;
}
void main(){
  vec2 p=world.xz,u=vec2(dot(p,grain),dot(p,vec2(-grain.y,grain.x)));
  float px=max(length(fwidth(p)),1e-4);
  vec3 c=albedo;${detailed ? " c=streetColour(c,code);vec3 lawn=lawnLight(ancientMaterial);if(code>1.5&&code<2.5)c*=lawn;" : ""}
  // Grain finer than a pixel is left out: it would only shimmer.
  float n=noise(p*1.7),fine=px<.06?mix(noise(p*23.),.5,smoothstep(.02,.06,px)):.5;
  float waveDx=0.,waveDz=0.,shade=.5;
${withNormals ? "  float lenN=length(vNormal);\n  vec3 groundN=lenN>1e-6?vNormal/lenN:vec3(0.,1.,0.);" : "  vec3 rawN=cross(dFdx(world)*512.,dFdy(world)*512.);\n  float lenN=length(rawN);\n  vec3 groundN=lenN>1e-6?(rawN.y<0.?-rawN:rawN)/lenN:vec3(0.,1.,0.);"}
#ifndef MODERN_ONLY
${detailed ? "  if(ancientMaterial>.5&&ancientMaterial<1.5)c=romeGround(c,code,u,p,px,groundN);else if(pompeiiDetailed())c=pompeiiGround(c,code,u,p,px);\n  if(!romePaved)" : "  "}if(ancientMaterial>.5&&!(code>.5&&code<1.5)){
    c=ancientGround(c,code,u,p,px,n,groundN);${detailed ? " if(pompeiiDetailed())c=pompeiiEarth(c,code,p);" : ""}
  }else
#endif
  if(code<.5){
    c*=.94+.08*n+.04*fine;
  }else if(code<1.5){
    // The small waves drift on the water's clock; the swells under them hold still.
    vec2 q=p+waterDrift();
    float waveA=noise(vec2(q.x*1.3+q.y*.4,q.y*3.2)),waveB=noise(q*7.),wave=waveA*.6+waveB*.4;
    // Each wave's shading fades into its average as it shrinks under a pixel: unfiltered, a wide canal seen from afar
    // turns to grain.
    shade=mix(.5,waveA,sharp(.31,px))*.6+mix(.5,waveB,sharp(.14,px))*.4;
    if(sunShadowParams.x>=-0.5){
      float mid=sharp(.45,px),detail=sharp(.18,px);
      float swell=noise(vec2(p.x*.14+p.y*.06,p.y*.28));
      float sx=noise(vec2((p.x+.6)*.14+p.y*.06,p.y*.28));
      float sz=noise(vec2(p.x*.14+(p.y+.6)*.06,(p.y+.6)*.28));
      waveDx=(sx-swell)*1.6;
      waveDz=(sz-swell)*1.6;
      if(mid>.01){
        vec2 m=p+waterDrift()*.4;
        float mw=noise(vec2(m.x*.55+m.y*.2,m.y*1.2));
        float mx=noise(vec2((m.x+.25)*.55+m.y*.2,m.y*1.2));
        float mz=noise(vec2(m.x*.55+(m.y+.25)*.2,(m.y+.25)*1.2));
        waveDx+=(mx-mw)*2.4*mid;
        waveDz+=(mz-mw)*2.4*mid;
      }
      if(detail>.01){
        float wx=noise(vec2((q.x+.08)*1.3+q.y*.4,q.y*3.2))*.6+noise((q+vec2(.08,0.))*7.)*.4;
        float wz=noise(vec2(q.x*1.3+(q.y+.08)*.4,(q.y+.08)*3.2))*.6+noise((q+vec2(0.,.08))*7.)*.4;
        waveDx+=(wx-wave)*6.*detail;
        waveDz+=(wz-wave)*6.*detail;
      }
    }
    vec3 wake=waterWakes3(p);
    waveDx+=wake.x;
    waveDz+=wake.y;
    c=mix(c*(.9+.16*shade),vec3(.8,.84,.82),min(wake.z,.6));
  }
#ifndef ANCIENT_ONLY
  else if(code<2.5){
    ${detailed ? "c=lawnGround(c,p,px);" : "float blades=noise(vec2(u.x*40.,u.y*6.));c*=.84+.22*n+.1*(fine-.5)+.08*(blades-.5)*sharp(.05,px);"}
    if(seasonGreen<.999){float gl=dot(c,vec3(.299,.587,.114));c=mix(vec3(gl*.92+.014,gl*.87+.008,gl*.74),c,seasonGreen);}
  }else if(code<3.5){
    float plants=smoothstep(.45,.62,noise(p*5.)+.25*fine);
    vec3 bedP=seasonGreen<.999?mix(vec3(.23,.21,.17),vec3(.22,.33,.15),seasonGreen):vec3(.28,.4,.19);${detailed ? " bedP*=mix(vec3(1.),lawn,seasonGreen);" : ""}
    c=mix(c*(.8+.25*fine),bedP*(.75+.45*noise(p*11.)),plants*(seasonGreen<.999?mix(.42,1.,seasonGreen):1.));
  }else if(code<4.5){
    ${detailed ? "c=woodsGround(c,lawn,p,px);" : "c*=.78+.25*n+.12*noise(p*9.);"}
    if(seasonGreen<.999){float wl=dot(c,vec3(.299,.587,.114));c=mix(vec3(wl*.95,wl*.89,wl*.77),c,seasonGreen);}
  }else if(code<5.5){
    float speck=hash(p*34.);
    float earth=noise(p*.22)*.6+noise(p*1.4)*.4;
    c*=.84+.14*n+.12*(earth-.5)+(.22*speck-.11)*sharp(.03,px);
  }else if(streetFinish&&(code<12.5||abs(code-14.)<.5||abs(code-17.)<.5)){
    c=paving(c,u,p,px,n);
  }else if(code<6.5){
    vec3 b=bond(u,${brick(".055", ".11")},1.2);
    float tone=hash(b.xy+7.);
    c*=.84+.26*tone*sharp(${brick(".055", ".11")},px)+.06*n;
    c*=1.-.45*joint(b.z,${brick(".0038", ".008")},px)*sharp(${brick(".045", ".09")},px);
  }else if(code<7.5){
    vec3 b=herring(vec2(u.x+u.y,u.y-u.x)*.7071,${brick(".0417", ".085")});
    float tone=hash(b.xy*1.7+3.);
    c*=.86+.24*tone*sharp(${brick(".0417", ".085")},px)+.05*n;
    c*=1.-.5*joint(b.z,${brick(".0028", ".007")},px)*sharp(${brick(".034", ".07")},px);
  }else if(code<9.5){
    float repair=smoothstep(.55,.75,noise(p*.6));
    c*=.95+.05*n+.07*(fine-.5)-.05*repair;
    c*=1.+(.12*hash(p*60.)-.06)*sharp(.02,px);
  }else if(code<10.5){
    vec2 q=u/${brick(".125", ".18")},f=fract(q);
    float tone=hash(floor(q)+19.);
    c*=.91+.12*tone*sharp(${brick(".125", ".18")},px)+.04*n;
    vec2 e=min(f,1.-f)*${brick(".125", ".18")};
    c*=1.-.4*joint(min(e.x,e.y),${brick(".0032", ".006")},px)*sharp(${brick(".0975", ".14")},px);
  }else if(code<11.5){
    float q=u.x/.42,e=min(fract(q),1.-fract(q))*.42;
    c*=.95+.08*hash(vec2(floor(q),3.))+.04*fine;
    c*=1.-.4*joint(e,.005,px)*sharp(.2,px);
  }else if(code<12.5){
    float q=u.x/.36,e=min(fract(q),1.-fract(q))*.36;
    c*=.9+.12*hash(vec2(floor(q),5.))+.05*fine;
    c*=1.-.45*joint(e,.006,px)*sharp(.15,px);
  }else if(code<13.5){
    float q=u.y/.09,e=min(fract(q),1.-fract(q))*.09;
    c*=.86+.18*hash(vec2(floor(q),floor(u.x/1.3+hash(vec2(floor(q),1.)))))+.08*noise(vec2(u.x*3.,u.y*30.));
    c*=1.-.5*joint(e,.004,px)*sharp(.06,px);
  }else if(code<14.5){
    vec2 q=u/.25,f=fract(q);
    c*=.93+.08*hash(floor(q))*sharp(.25,px)+.04*n;
    vec2 e=min(f,1.-f)*.25;
    c*=1.-.3*joint(min(e.x,e.y),.005,px)*sharp(.15,px);
  }else if(code<15.5){
    ${detailed ? "c=pitEarth(c,p,px);" : "c*=.85+.3*fine;"}
  }else if(code>17.5&&code<18.5){
    // Polygonal volcanic basalt paving (basoli) with bold per-stone variation and dusty sand-filled joints.
    vec3 b=basoli(p,.52);
    float tone=hash(b.xy+13.),tint=hash(b.xy*1.9+31.);
    float s1=sharp(.78,px),s2=sharp(.62,px);
    c*=mix(vec3(.92,.95,1.04),vec3(1.07,1.02,.94),tint*s1);
    c*=.74+.46*tone*s1+.06*n+.05*(fine-.5);
    float groove=joint(b.z,.024,px)*s2;
    float edgeShade=joint(b.z,.052,px)*s2;
    c*=1.-.22*edgeShade;
    c=mix(c,vec3(.56,.52,.45),groove*.68);
  }else if(code>22.5){ vec2 q=u/.2083,id=floor(q),edge=abs(fract(q)-.5);
    float s1=sharp(.22,px),s2=sharp(.15,px),stain=smoothstep(.48,.82,noise(p*.42)*.62+noise(p*1.9)*.38);
    c*=mix(vec3(.96,.97,1.00),vec3(1.02,1.00,.96),mix(.5,hash(id*1.7+31.),s1));
    c*=(.93+.10*mix(.5,hash(id+13.),s1)+.07*(n-.5)+.05*(fine-.5))*(1.-.15*stain);
    c*=1.-.28*joint((.5-max(edge.x,edge.y))*.2083,.0022,px)*s2;
  }else if(code>20.5){
    vec2 sett=u.yx/vec2(.115,.073)+vec2(.12*noise(p*2.7),.15*n);
    sett.x+=.5*mod(floor(sett.y),2.)+.19*hash(vec2(floor(sett.y),17.));
    vec2 local=fract(sett)-.5,edge=abs(local)*vec2(.115,.073)-vec2(.048,.027);
    float rim=.008-length(max(edge,0.))-min(0.,max(edge.x,edge.y));
    float tone=hash(floor(sett)),close=sharp(.115,px);
    c*=mix(vec3(.52,.52,.56),vec3(.93,.88,.79),mix(.5,tone,close));
    c*=.69+.22*n+.17*fine+.15*noise(p*.49)+close*(.13*local.y-.12*local.x);
    c*=1.-mix(.12,.26*joint(rim,.003,px)+.14*joint(rim,.008,px),close);
  }else if(code>19.5){
    vec2 slab=u/.166667,edge=abs(fract(slab)-.5);
    float groove=abs(fract(slab.y*6.)-.5),tint=hash(floor(slab)+9.);
    c*=.67+.17*mix(.5,tint,sharp(.18,px))+.16*n+.12*fine+.12*noise(p*.35);
    c*=1.-.38*joint((.5-max(edge.x,edge.y))*.166667,.003,px)*sharp(.15,px);
    c*=1.-.34*joint((.5-groove)*.02778,.0018,px)*sharp(.037,px);
    c*=1.+.065*sin(slab.y*37.6991)*sharp(.028,px);
  }else if(code>18.5){
    // Large rectangular stone ashlar flagstones (travertine fora and civic plazas).
    vec3 b=bond(u,.62,1.65);
    float tone=hash(b.xy+29.);
    float s1=sharp(.75,px);
    c*=.88+.20*tone*s1+.04*n+.03*(fine-.5);
    c*=1.-.42*joint(b.z,.016,px)*sharp(.58,px);
  }
#endif
  ${detailed ? `DARK_BRICKS float obs=1.-smoothstep(.08,.30,px);
  vec3 surfN=vec3(0.,1.,0.);float surfRough=.85;
  // Generic sett and brick normal maps would emboss a second, rectangular grid across the lava.
  if(romePaved){surfN=romeN;surfRough=romeRough;}else if(ancientMaterial<2.5)c=sampleGroundSurface(c,code,u,grain,obs,surfN,surfRough); JOINT_FLOOR vec4 fallen=ancientMaterial>.5?vec4(0.):fallenLeaves(p,px,code);if(code!=1.)c=mix(c,fallen.rgb,fallen.a);` : ""}
  sunSmoothGround=ancientMaterial>2.5&&px<.08; if((sunkenCanal||planarWater)&&code==1.)sunSmoothGround=true;
  float shadowVis=1.;
  vec3 lit=sunShade(c,code>.5&&code<1.5?vec3(0.,1.,0.):groundN,true,shadowVis);
  ${detailed ? `if(obs>.001&&!(code>.5&&code<1.5)&&sunShadowParams.x>=-0.5){
    float relief=1.+dot(surfN-vec3(0.,1.,0.),sunDir)*1.15*shadowVis*(1.-nightGlow);
    lit*=clamp(relief,.72,1.28);
    lit*=mix(1.,romeSky,(1.-shadowVis)*(1.-nightGlow)*obs);
  }` : ""}
  vec2 lamp=lightAt(world);${detailed ? groundLampChunk : ""}
  if(code>.5&&code<1.5${withNormals ? "||waterCoverage>0." : ""}){${withNormals ? `
    // Preserve the actual ground lighting under partial reflections. A
    // replacement colour would disagree with the adjacent dry triangle.
    vec3 dry=lit;
    if(code!=1.) lit=sunShade(albedo*.98,vec3(0.,1.,0.),true,shadowVis);` : ""}
    if(sunShadowParams.x>=-0.5){
      if(planarWater)lit=planarCanalWater(lit,p,vec2(waveDx,waveDz),px,shadowVis); else if(sunkenCanal)lit=quayWater(lit,p,vec2(waveDx,waveDz),px,shadowVis);
      else if(streetFinish){
        float bank=1.-step(.5/255.,abs(albedo.g-quayGreen));
        lit=canalWater(lit,p,vec2(waveDx,waveDz),px,shade,bank);
      }else{
        ${withNormals
          ? "// Open horizon water reflects coastal sky mist rather than urban canal brick."
          : "// The far quay's fronts, brick and leaves by turns along the water, lit as the day lights them."}
        vec3 fronts=${withNormals
          ? "mix(sunSkyTint,sunAmbient,.45)*(.85+.25*sunGrade.w)"
          : "mix(vec3(.26,.17,.13),vec3(.13,.17,.11),smoothstep(.3,.7,noise(p*.07)))*(sunAmbient+sunColor*.5)*sunGrade.w"};
        lit=waterMirror(lit,world,vec2(waveDx,waveDz),viewAway,viewTilt,fronts);
      }
    }
    if(!sunkenCanal&&!planarWater)lit=waterSunReflection(lit,waveDx,waveDz,viewAway,viewTilt,shadowVis);
    if(lightOn>0.){
      // Water takes none of the light the lamps throw on the ground: it stays dark and mirrors the lights themselves.
      lit+=lampLight(mirrored(p,px,world.y))*nightGlow*(planarWater?.32:1.);
      lamp=vec2(0.);
    }${withNormals ? `
    if(code!=1.) lit=mix(dry,lit,waterCoverage);` : ""}
  }
${detailed ? "  if(code==1.&&fallen.a>.01)lit=mix(lit,sunShade(fallen.rgb,vec3(0.,1.,0.),true,shadowVis),fallen.a);\n" : ""}  lit+=c*(lampLight(lamp)+responseLight(world))*nightGlow;${detailed ? groundGlowChunk : ""}
  if((code>22.5||(code>19.5&&code<20.5&&world.y>2.5))&&nightGlow>0.)lit+=c*vec3(.84,.68,.36)*(.80+.20*cos(u.x*2.154)*(.65+.35*cos(u.y*1.45)))*nightGlow;
  // Roll off strong glints and lamplight after lighting, retaining the colour of the stone.
  if(streetFinish&&(code==1.||(code>=6.&&code<=12.)||code==14.||code==17.)){
    // Keep reflected lamp colour on stone below the brightness of the windows. A red-light window's glow keeps its red:
    // cooled with the lamps it would vanish from the paving.
    vec3 accent=code!=1.?c*accentLight(lamp)*nightGlow:vec3(0.);
    lit-=accent;
    if(code!=1.)lit*=mix(vec3(1.),vec3(.56,.68,.82),clamp(nightGlow,0.,1.));${detailed ? groundWarmChunk : ""}
    float peak=max(lit.r,max(lit.g,lit.b));
    // Night bloom adds the lamp halo later. Leave it room on lit paving.
    float knee=code==1.?.76:mix(.76,.48,nightGlow);
    lit/=1.+max(0.,peak-knee);
    lit+=accent/(1.+max(0.,max(accent.r,max(accent.g,accent.b))-knee));
  }${detailed ? "\n  if(obs>.001&&!(code>.5&&code<1.5))lit+=groundSheen(normalize(groundN+(surfN-vec3(0.,1.,0.))),surfRough,shadowVis,lamp,obs);\n  lit+=aerialStreetGlow(world.xz,px,code,viewEye.w);" : ""}
  fragColor=vec4(skyTint(lit),1.);
}`;
}

export const groundFragmentShader = buildGroundFragmentShader(false, false);
export const groundTerrainFragmentShader = buildGroundFragmentShader(true, false);
export const groundDetailedFragmentShader = buildGroundFragmentShader(false, true);
export const groundTerrainDetailedFragmentShader = buildGroundFragmentShader(true, true);

/** Reverses each ground layer's triangles so the first surface to take a pixel is the top layer. */
export function topFirstGround(ground: Float32Array, layers: readonly number[], stride = groundFloats,
  out: Float32Array = new Float32Array(ground.length), offset = 0): Float32Array {
  const triangle = 3 * stride;
  for (let i = 0; i + 1 < layers.length; i++) {
    const from = layers[i]! * stride, to = layers[i + 1]! * stride;
    for (let at = from, back = to - triangle; at < to; at += triangle, back -= triangle)
      for (let k = 0; k < triangle; k++) out[offset + back + k] = ground[at + k]!;
  }
  return out;
}
