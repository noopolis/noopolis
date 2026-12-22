// One city material for the baked trees and their cards. The depth pass uses the same moving
// branches, leaf cutouts and complementary coverage, with the cards turned toward the sun.
import { DoubleSide, GLSL3, NoBlending, RawShaderMaterial, type BufferGeometry, type Material, type Texture, type WebGLRenderer } from "three";
import { anchorLod } from "./lod-mask.ts";
import { lightChunk } from "./light-chunks.ts";
import { lodFadeChunk, skyFragmentChunk, skyVertexChunk, treePointShader } from "./shader-chunks.ts";
import { sunFragmentChunk, sunVertexChunk } from "./sun-chunks.ts";
import { trackTreeLoad } from "./tree-assets.ts";
import { TreeDraws } from "./tree-draws.ts";
import type { TreeFrame } from "./tree-field.ts";
import type { ShadowCaster } from "./sun-shadow-pass.ts";

const vertex = `precision highp float;
in vec3 position;
in vec3 color;
in vec4 itemAtScale;
in vec3 itemTurnStep;
in vec3 itemInk;
in vec3 itemDeformation;
in vec2 itemGait;
in vec4 itemPaletteA;
in vec4 itemPaletteB;
in vec4 itemIdle;
uniform mat4 projectionMatrix;
uniform vec2 viewAway;
uniform float viewTilt;
uniform vec3 sunDir;
out vec3 world;
out vec3 paint;
out vec2 uv;
flat out vec3 bark;
flat out vec4 mask;
flat out float top;
${treePointShader}
${skyVertexChunk(true)}
${sunVertexChunk()}
vec3 unpackInk(float v){
  return vec3(floor(v/65536.),mod(floor(v/256.),256.),mod(v,256.))/255.;
}
void main(){
  // mask: surface (card, bark, solid leaf, cutout), atlas layer, stage, mesh share.
  bool card=color.b<0.;
  float kind=card ? -1. : min(2.,floor(color.b));
  mask=vec4(kind,card ? itemIdle.y : itemPaletteB.y,itemIdle.z,itemIdle.w);
  vec2 turn=itemTurnStep.xy;
  bark=unpackInk(itemPaletteA.x);
  paint=itemInk;
  vec3 p;
  top=0.;
  if(card){
#ifdef TREE_DEPTH
    vec3 front=sunDir;
    vec2 face=normalize(front.xz+vec2(.0001,0.));
#else
    vec2 face=-viewAway;
    vec3 front=vec3(face.x*cos(viewTilt),sin(viewTilt),face.y*cos(viewTilt));
#endif
    vec3 right=vec3(face.y,0.,-face.x), up=cross(front,right);
    top=smoothstep(.55,.9,front.y);
    float width=1.06*itemTurnStep.z*itemIdle.x;
    float h=mix(position.y,.65,top);
    vec3 axis=treePoint(vec3(0.,h,0.),itemDeformation,itemGait);
    p=vec3(turn.x*axis.x-turn.y*axis.z,axis.y,turn.y*axis.x+turn.x*axis.z);
    p+=width*(position.x*right+top*(position.y-.5)*up);
    uv=position.xy+vec2(.5,0.);
  }else{
    vec3 point=treePoint(position,itemDeformation,itemGait);
    p=vec3(turn.x*point.x-turn.y*point.z,point.y,turn.y*point.x+turn.x*point.z);
    uv=vec2(color.g,color.b-2.);
    paint=color.r<0. ? -color.r*itemInk : -color.g*unpackInk(itemPaletteA[int(color.r)-1]);
  }
  world=itemAtScale.xyz+itemAtScale.w*p;
  sunVertex(world);
#ifdef TREE_DEPTH
  gl_Position=sunShadowCoord;
#else
  skyVertex(world);
  gl_Position=projectionMatrix*vec4(world,1.);
#endif
}`;

const fragment = `precision highp float;
uniform highp sampler2DArray crowns;
uniform bool baked;
in vec3 world;
in vec3 paint;
in vec2 uv;
flat in vec3 bark;
flat in vec4 mask;
flat in float top;
out vec4 fragColor;
${lodFadeChunk}
#ifndef TREE_DEPTH
uniform vec3 daylightGain;
uniform float nightGlow;
${sunFragmentChunk()}
${skyFragmentChunk(true)}
${lightChunk(true)}
#endif
// Analytical botanical sprig of nine small ovate leaves on a shoot so close-up cards read as
// real foliage clusters instead of giant star-shaped paper cutouts.
vec3 sprigLeaf(vec2 p, vec2 c, float ang, float len, float wid, float tone, float pad){
  vec2 d=p-c;
  float ca=cos(ang), sa=sin(ang);
  vec2 q=vec2(d.x*ca+d.y*sa, -d.x*sa+d.y*ca);
  float u=q.x/len;
  float au=abs(u);
  if(au>=1.+pad) return vec3(0.);
  float t=max(0.,1.-u*u);
  // Pointed tip at +u, rounded base at -u, fine organic edge wave.
  float shape=wid*pow(t,.62)*(1.-.18*u)*(.93+.07*sin(u*16.));
  float dist=abs(q.y)-(shape+pad*wid);
  if(dist>0.) return vec3(0.);
  float vein=.90+.12*smoothstep(0.,max(.005,shape*.55),abs(q.y))+.05*u;
  return vec3(1.,tone*vein,1.);
}
vec3 evaluateSprig(vec2 p, float pad){
  // Thin curved central shoot in dark twig shade.
  float stemX=.5+.035*sin((p.y-.1)*4.2);
  bool stem=p.y>.05 && p.y<.82 && abs(p.x-stemX)<(.016+pad*.04);
  vec3 hit=stem ? vec3(.5,.58,0.) : vec3(0.);
  // 9 staggered small leaves arranged along the shoot with per-leaf tone variation.
  vec3 l;
  l=sprigLeaf(p,vec2(.29,.23),2.42,.19,.094,.84,pad); if(l.x>0.) hit=l;
  l=sprigLeaf(p,vec2(.70,.26),0.68,.19,.094,.90,pad); if(l.x>0.) hit=l;
  l=sprigLeaf(p,vec2(.23,.45),2.68,.20,.098,.93,pad); if(l.x>0.) hit=l;
  l=sprigLeaf(p,vec2(.76,.48),0.44,.20,.098,.98,pad); if(l.x>0.) hit=l;
  l=sprigLeaf(p,vec2(.44,.38),1.82,.17,.086,.88,pad); if(l.x>0.) hit=l;
  l=sprigLeaf(p,vec2(.57,.56),1.26,.18,.090,1.02,pad); if(l.x>0.) hit=l;
  l=sprigLeaf(p,vec2(.30,.68),2.24,.19,.094,1.04,pad); if(l.x>0.) hit=l;
  l=sprigLeaf(p,vec2(.68,.70),0.86,.19,.094,1.08,pad); if(l.x>0.) hit=l;
  l=sprigLeaf(p,vec2(.50,.84),1.55,.18,.090,1.12,pad); if(l.x>0.) hit=l;
  return hit;
}
void main(){
  bool card=mask.x<0.;
  if(mask.w<1. && mask.w>0.){
    if(card==(lodOrder()<mask.w)) discard;
  }
  vec3 ink=paint;
  bool leaf=mask.x>.5;
  if(card){
    // Individual masks leave the underlying wood intact even in winter. Box-filtered mips
    // retain small sprays with a lower coverage threshold in the distance.
    vec3 field;
    if(baked){
      field=texture(crowns,vec3(uv,mask.y)).rgb;
      if(top>0.) field=mix(field,texture(crowns,vec3(uv,mask.y+1.)).rgb,top);
    }else{
      float trunk=abs(uv.x-.5)<.018 && uv.y<.75 ? .6 : 0.;
      float crown=length((uv-vec2(.5,.64))*vec2(.8,1.))<.32 ? .7 : 0.;
      field=vec3(trunk,crown,crown);
    }
    float shade=mask.z<.5 ? 0. : mask.z<1.5 ? field.g : field.b;
    leaf=shade>.19;
    if(!leaf && field.r<.16) discard;
    ink=leaf ? paint*max(.78,1.22*shade) : bark*max(.6,1.4*field.r);
  }else if(mask.x>1.5 && baked){
    float pad=clamp(max(fwidth(uv.x),fwidth(uv.y))*1.4,0.,.22);
    vec3 sprig=evaluateSprig(uv,pad);
    if(sprig.x<.25) discard;
    if(sprig.z<.5){
      leaf=false;
      ink=bark*.78;
    }else{
      float mottle=texture(crowns,vec3(uv,mask.y)).g;
      ink*=sprig.y*(.92+.14*mottle);
    }
  }
#ifdef TREE_DEPTH
  fragColor=vec4(0.);
#else
  vec3 raw=cross(dFdx(world)*512.,dFdy(world)*512.);
  vec3 normal=raw/max(length(raw),1.e-9);
  float ndl=dot(normal,sunDir);
  // Translucent sprays catch soft light on both sides; warm natural olive-green balance counters cool sky ambient.
  if(leaf) ink*=vec3(1.19,1.33,.92);
  float light=card ? .56 : leaf ? .48+.36*abs(ndl) : max(0.,ndl);
  sunShadowSoft=leaf ? .46 : .08;
  float shadow=sunShadowAt(light);
  vec3 c=sunShadeWithN(ink,light,shadow,normal);
  if(leaf && !card && sunDir.y>.04 && shadow>.1){
    c+=ink*sunColor*vec3(.07,.09,.06)*pow(max(0.,-ndl),1.8)*shadow*sunGrade.w;
  }
  if(nightGlow>0.) c+=ink*(lampLight(lightAt(world))+responseLight(world))*nightGlow;
  fragColor=vec4(skyTint(c),1.);
#endif
}`;

export class TreeLayer extends TreeDraws {
  private readonly atlas = { value: null as Texture | null };
  private readonly baked = { value: false };
  private started = false;
  private disposed = false;
  readonly colour: RawShaderMaterial;
  readonly depth: RawShaderMaterial;

  constructor(scene: RawShaderMaterial) {
    super();
    const common = {
      vertexShader: vertex, fragmentShader: fragment, glslVersion: GLSL3, side: DoubleSide, blending: NoBlending,
      uniforms: { ...scene.uniforms, crowns: this.atlas, baked: this.baked },
    };
    this.colour = new RawShaderMaterial(common);
    this.depth = new RawShaderMaterial({ ...common, uniforms: { ...common.uniforms }, defines: { TREE_DEPTH: 1 }, colorWrite: false,
      polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
    anchorLod(this.colour);
    anchorLod(this.depth, scene.uniforms["sunLightMatrix"]?.value);
  }

  emit(renderer: WebGLRenderer, frame: TreeFrame | null | undefined, emit: (g: BufferGeometry, m: Material) => void, casters: ShadowCaster[]): void {
    if (frame) this.prepare(renderer);
    for (const geometry of this.draw(frame ?? null)) {
      if (!this.visibility || this.visibility.visible(geometry)) emit(geometry, this.colour);
      casters.push({ geometry, instanced: true, still: true, material: this.depth });
    }
  }

  private prepare(renderer: WebGLRenderer): void {
    if (this.started) return;
    this.started = true;
    void trackTreeLoad(import("./tree-atlas.ts").then(module => module.loadTreeAtlas(renderer))).then(texture => {
      if (this.disposed) return texture.dispose();
      this.atlas.value = texture;
      this.baked.value = true;
      this.generation++; // Refresh the shadow map even if the camera never moved.
    }, (error: unknown) => console.error("Tree atlas failed to load", error));
  }

  override dispose(): void {
    super.dispose();
    this.disposed = true;
    this.atlas.value?.dispose();
    this.colour.dispose();
    this.depth.dispose();
  }
}
