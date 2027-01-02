// One city material for the baked trees and their cards. The depth pass uses the same moving
// branches, leaf cutouts and complementary coverage, with the cards turned toward the sun.
import { DoubleSide, GLSL3, NoBlending, RawShaderMaterial, type BufferGeometry, type Material, type Texture, type WebGLRenderer } from "three";
import type { RenderLook } from "../../core/index.ts";
import { anchorLod } from "./lod-mask.ts";
import { leafNightChunk } from "./lamp-field.ts";
import { lightChunk } from "./light-chunks.ts";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { lodFadeChunk, skyFragmentChunk, skyVertexChunk, treePointShader } from "./shader-chunks.ts";
import { sunFragmentChunk, sunVertexChunk } from "./sun-chunks.ts";
import { trackTreeLoad } from "./tree-assets.ts";
import { crownFragmentChunk, crownLightChunk, crownVertexChunk } from "./tree-crown-chunks.ts";
import { foliageCutChunk, foliageLightChunk, foliageVertexChunk } from "./tree-foliage-chunks.ts";
import { TreeDraws } from "./tree-draws.ts";
import type { TreeFrame } from "./tree-field.ts";
import type { ShadowCaster } from "./sun-shadow-pass.ts";
import { warmTreeAtlasInput } from "./tree-atlas-input.ts";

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
${eyeDepthUniform}
uniform vec2 viewAway;
uniform float viewTilt;
out vec3 world;
out vec3 paint;
out vec2 uv;
flat out vec3 bark;
flat out vec4 mask;
flat out float top;
flat out float farPicture;
out vec4 farAt;
${treePointShader}
${crownVertexChunk}
${skyVertexChunk(true)}
${sunVertexChunk()}
vec3 unpackInk(float v){
  return vec3(floor(v/65536.),mod(floor(v/256.),256.),mod(v,256.))/255.;
}
${foliageVertexChunk}
void main(){
  // mask: surface (card, bark, solid leaf, cutout, grown leaf, grown bark), atlas layer, stage, mesh share.
  bool card=color.b<0.;
  float kind=card ? -1. : min(2.,floor(color.b));
  mask=vec4(kind,card ? itemIdle.y : itemPaletteB.y,itemIdle.z,itemIdle.w);
  vec2 turn=itemTurnStep.xy;
  bark=unpackInk(itemPaletteA.x);
  paint=itemInk;
  bool foliage_=!card && foliageVertex(mask,uv,paint);
  vec3 p;
  top=0.;
  farPicture=card && detailed ? itemPaletteB.z : 0.;
  farAt=vec4(0.);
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
    float width=1.06*(farPicture>.5 ? itemDeformation.x : itemTurnStep.z)*itemIdle.x;
    float h=mix(position.y,.65,top);
    vec3 axis=treePoint(vec3(0.,h,0.),itemDeformation,itemGait);
    p=vec3(turn.x*axis.x-turn.y*axis.z,axis.y,turn.y*axis.x+turn.x*axis.z);
    p+=width*(position.x*right+top*(position.y-.5)*up);
    uv=position.xy+vec2(.5,0.);
    vec3 petals=unpackInk(itemPaletteA.z);
    if(farPicture>.5 && petals.b>petals.g+.004) paint=petals;
    if(farPicture>.5) farAt=farCells(face,position.x*right+(position.y-.5)*up,turn);
  }else{
    vec3 point=treePoint(position,itemDeformation,itemGait);
    p=vec3(turn.x*point.x-turn.y*point.z,point.y,turn.y*point.x+turn.x*point.z);
    if(!foliage_){
    uv=vec2(color.g,color.b-2.);
    paint=color.r<0. ? -color.r*itemInk : (color.g>0. ? 2.*fract(color.r) : -color.g)*unpackInk(itemPaletteA[int(color.r)-1]);
    }
  }
  vec2 lean=vec2(turn.x*itemGait.x-turn.y*itemGait.y,turn.y*itemGait.x+turn.x*itemGait.y);
  world=itemAtScale.xyz+itemAtScale.w*p;
#ifndef TREE_DEPTH
  if(detailed) crownVertex(p,lean,world,card);
  if(foliage_) foliageLight(turn);
#endif
  vec3 lit=world;
#ifndef TREE_DEPTH
  // A card stands in the middle of its own shadow. Its crown shades itself (crownLight), so only what stands before the crown counts.
  if(card && detailed) lit+=sunDir*.6*itemTurnStep.z*itemIdle.x*itemAtScale.w;
#endif
  sunVertex(lit);
#ifdef TREE_DEPTH
  gl_Position=sunShadowCoord;
  // About ten planes lie behind each other toward the sun: one in three (each has its own sixteen of u) gives the same shade.
  if(detailed && mask.x>1.5 && mask.x<2.5 && mod(floor(uv.x/16.),3.)>.5) gl_Position=vec4(2.,2.,2.,1.);
  if(mask.x>2.5 && mask.x<3.5 && uv.x>.5) gl_Position=vec4(2.,2.,2.,1.);
#else
  skyVertex(world);
  gl_Position=projectionMatrix*vec4(world,1.);
  ${eyeDepth}
#endif
}`;

export const treeFragmentShader = `precision highp float;
uniform highp sampler2DArray crowns;
uniform bool baked;
in vec3 world;
in vec3 paint;
in vec2 uv;
flat in vec3 bark;
flat in vec4 mask;
flat in float top;
flat in float farPicture;
in vec4 farAt;
out vec4 fragColor;
${lodFadeChunk}
${crownFragmentChunk}
${foliageCutChunk}
#ifndef TREE_DEPTH
uniform vec3 daylightGain;
uniform float nightGlow;
uniform float streetNight;${leafNightChunk}
${sunFragmentChunk()}
${skyFragmentChunk(true)}
${lightChunk(true)}
${crownLightChunk}
${foliageLightChunk}
// More than 1: the picture pass keeps the dark tones between the leaves as they are (detailed-post-shaders.ts).
#define LEAF_TONES 1.8
#endif
void main(){
  bool card=mask.x<0.;
  // Read before any point is cut out: beside a cut point some graphics cards know no slope, and leaf edges would be black.
  vec3 raw=cross(dFdx(world)*512.,dFdy(world)*512.), face=raw/max(length(raw),1.e-9);
  if(mask.w<1. && mask.w>0.){
    if(card==(lodOrder()<mask.w)) discard;
  }
  if(mask.x>2.5){
    vec4 picture=foliageAt(uv,mask);
#ifdef TREE_DEPTH
    fragColor=vec4(0.);
#else
    vec3 c=foliageColour(picture,paint,bark,mask,face);
    if(nightGlow>0.){
      c=mix(c,mask.x<3.5 && mask.z>.5 ? leafNight(c) : woodNight(c),nightGlow);
      c+=paint*picture.b*(lampLight(lightAt(world))+responseLight(world))*nightGlow;
    }
    // Without this the picture pass lifts pale bark in the shade to one grey, and its relief is gone.
    fragColor=vec4(skyTint(c),mask.x<3.5 ? LEAF_TONES : 1.+(LEAF_TONES-1.)*paleBark(paint));
#endif
    return;
  }
  vec3 ink=paint;
  bool leaf=mask.x>.5;
  if(card && farPicture>.5){
    vec4 picture=farPictureAt();
    leaf=mask.z>.5 && picture.a>(mask.z<1.5 && petal(paint)<.5 ? .7 : .42);
    float wood=mask.z<.5 ? picture.r : picture.g;
    if(!leaf && wood<.17) discard;
#ifdef TREE_DEPTH
    fragColor=vec4(0.);
#else
    vec3 c=farColour(leaf,leaf ? picture.b*2. : wood,paint,bark);
    if(nightGlow>0.){
      c=mix(c,leaf ? leafNight(c) : woodNight(c),nightGlow);
      c+=(leaf ? paint*picture.b : bark*wood)*(lampLight(lightAt(world))+responseLight(world))*nightGlow;
    }
    fragColor=vec4(skyTint(c),leaf ? LEAF_TONES : 1.);
#endif
    return;
  }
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
    ink=leaf ? paint*(detailed ? .5+.75*shade : max(.73,1.4*shade)) : bark*max(.6,1.4*field.r);
  }else if(mask.x>1.5 && baked){
    vec2 spray=detailed ? crownSpray(uv,mask.y) : texture(crowns,vec3(uv,mask.y)).rg;
    if(spray.r<.38) discard;
    ink*=detailed ? spray.g : .82+.45*spray.g;
  }
#ifdef TREE_DEPTH
  fragColor=vec4(0.);
#else
  vec3 normal=face;
  if(!card && !leaf && detailed){
    // Grey-brown ridged elm bark on 3D street tree trunks (vertical furrows + flaky grain + ridge normal relief).
    float ang=atan(normal.z,normal.x);
    float seed=fract(sin(dot(floor(world.xz*.5),vec2(12.9898,78.233)))*43758.5453)*6.283;
    float y=world.y*2.4;
    float furrow=sin(ang*15.+sin(y*2.1+seed)*1.1+seed)*.5+.5;
    float micro=sin(ang*34.+y*5.5+sin(ang*11.-y*3.2))*.5+.5;
    float ridge=mix(furrow,micro,.38);
    vec3 elmBase=mix(ink,vec3(.36,.33,.29),.48);
    ink=elmBase*(.72+.48*ridge)+vec3(.04,.04,.03)*smoothstep(.65,.95,micro);
    ink=mix(vec3(dot(ink,vec3(.3,.59,.11))),ink,.45)*.62;
    vec3 tang=normalize(cross(vec3(0.,1.,0.),normal)+vec3(1.e-4));
    float dRidge=cos(ang*15.+sin(y*2.1+seed)*1.1+seed);
    normal=normalize(normal+tang*dRidge*.26);
  }
  if(card && !leaf && detailed) ink=mix(vec3(dot(ink,vec3(.3,.59,.11))),ink,.45)*.7;
  float ndl=dot(normal,sunDir);
  // Translucent sprays catch light on both sides. A card carries baked canopy shading.
  float light=card ? .56 : leaf ? .39+.49*abs(ndl) : max(0.,ndl);
  sunShadowSoft=leaf ? .38 : .08;
  vec3 base=ink;
  if(detailed && leaf){
    float fine=card ? top*amsterdamWater : 0.;
    vec2 reach=mix(crownReach(card,fine),vec2(1.),nightGlow);
    vec3 leafInk=fine>0. ? ink*mix(1.,.82,fine) : ink;
    base=mix(crownInk(leafInk),leafInk,nightGlow)*reach.y;
    light=(card ? mix(.8,.6,fine) : .42+.42*abs(ndl))*reach.x/reach.y;
    sunShadowSoft=.2;
  }
  vec3 c=sunShadeWithN(base,light,sunShadowAt(light),normal);
  // By night the leaves shade each other and their wood, so little of the sky gets into a crown, and the eye sees no
  // green in it (leafNight). Lamps still light the leaves next to them.
  if(detailed && nightGlow>0.) c=mix(c,leaf ? leafNight(c) : woodNight(c),nightGlow);
  if(nightGlow>0.) c+=ink*(lampLight(lightAt(world))+responseLight(world))*nightGlow;
  fragColor=vec4(skyTint(c),1.);
#endif
}`;

/** Start the texture and its decoder module together after the city has painted. */
export function warmOpeningTreeAtlas(signal: AbortSignal, foliage: boolean): void {
  if (warmTreeAtlasInput(signal, foliage)) void import("./tree-atlas.ts").catch(() => {});
}

export class TreeLayer extends TreeDraws {
  private readonly atlas = { value: null as Texture | null };
  private readonly baked = { value: false };
  private readonly detailed = { value: false };
  private readonly foliage = { value: null as Texture | null };
  private readonly grown = { value: false };
  private growing = false;
  private started = false;
  private disposed = false;
  private canvas: EventTarget | undefined;
  readonly colour: RawShaderMaterial;
  readonly depth: RawShaderMaterial;

  constructor(scene: RawShaderMaterial) {
    super();
    const common = {
      vertexShader: vertex, fragmentShader: treeFragmentShader, glslVersion: GLSL3, side: DoubleSide, blending: NoBlending,
      uniforms: { ...scene.uniforms, crowns: this.atlas, baked: this.baked, detailed: this.detailed, foliage: this.foliage, grown: this.grown },
    };
    this.colour = new RawShaderMaterial(common);
    this.depth = new RawShaderMaterial({ ...common, uniforms: { ...common.uniforms }, defines: { TREE_DEPTH: 1 }, colorWrite: false,
      polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
    anchorLod(this.colour);
    anchorLod(this.depth, scene.uniforms["sunLightMatrix"]?.value);
  }

  emit(renderer: WebGLRenderer, frame: TreeFrame | null | undefined, emit: (g: BufferGeometry, m: Material) => void, casters: ShadowCaster[], look: RenderLook = "current", dropGrown = false): void {
    this.detailed.value = look === "detailed";
    if (frame) this.prepare(renderer);
    if (dropGrown) {
      this.growing = false;
      if (this.foliage.value) { this.foliage.value.dispose(); this.foliage.value = null; this.grown.value = false; }
    } else if (frame && look === "detailed") this.prepareGrown(renderer);
    for (const geometry of this.draw(frame ?? null)) {
      if (!this.visibility || this.visibility.visible(geometry)) emit(geometry, this.colour);
      casters.push({ geometry, instanced: true, still: true, material: this.depth });
    }
  }

  private prepare(renderer: WebGLRenderer): void {
    if (!this.canvas) (this.canvas = renderer.domElement).addEventListener("webglcontextrestored", this.restore);
    if (this.started) return;
    this.started = true;
    void trackTreeLoad(import("./tree-atlas.ts").then(module => module.loadTreeAtlas(renderer))).then(texture => {
      if (this.disposed) return texture.dispose();
      this.atlas.value = texture;
      this.baked.value = true;
      this.generation++; // Refresh the shadow map even if the camera never moved.
    }, (error: unknown) => console.error("Tree atlas failed to load", error));
  }

  // After a graphics reset the card has no pictures and the page no copy of them: plain crowns until they are in again.
  private readonly restore = (): void => {
    if (this.atlas.value) { this.atlas.value.dispose(); this.atlas.value = null; this.baked.value = this.started = false; }
    if (this.foliage.value) { this.foliage.value.dispose(); this.foliage.value = null; this.grown.value = this.growing = false; }
    this.generation++;
  };

  private prepareGrown(renderer: WebGLRenderer): void {
    if (this.growing) return;
    this.growing = true;
    void trackTreeLoad(import("./tree-atlas.ts").then(module => module.loadFoliage(renderer))).then(texture => {
      if (this.disposed || !this.growing) return texture.dispose();
      this.foliage.value = texture;
      this.grown.value = true;
      this.generation++;
    }, (error: unknown) => console.error("Leaf pictures failed to load", error));
  }

  override dispose(): void {
    super.dispose();
    this.disposed = true;
    this.canvas?.removeEventListener("webglcontextrestored", this.restore);
    this.atlas.value?.dispose();
    this.foliage.value?.dispose();
    this.colour.dispose();
    this.depth.dispose();
  }
}
