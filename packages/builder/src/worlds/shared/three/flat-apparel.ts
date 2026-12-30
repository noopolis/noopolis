import { BufferAttribute, Matrix4, Quaternion, RawShaderMaterial, Vector3, type Mesh, type Object3D } from "three";
import { indoorChunk, lodFadeChunk } from "./shader-chunks.ts";
import { roomLightChunk } from "./room-light-chunks.ts";
import { homeLight } from "./flat-light.ts";
import { Pieces } from "./flat-utensils.ts";
import type { TrafficItem } from "./scene-input.ts";

// Paint in bind space once. A narrow, broken band along the knuckles joins small pockets in the
// finger webs. Most of the palm and the back of the hand stay clear, as do the fingertips.
export function foamPatch(x: number, y: number, z: number, tall: boolean): number {
  const u = Math.abs(x) - (tall ? .483 : .438), v = (tall ? 1.065 : 1.013) - y, w = z - (tall ? .177 : .139);
  const band = (d: number, r: number) => Math.max(0, 1 - d * d / (r * r));
  const across = w - .42 * (v - .062);
  const joints = band(v + .32 * (w - .04) - (tall ? .06 : .068), .018);
  const gap = Math.min(...[.018, .039, .06].map(p => Math.abs(across - p)));
  const webs = band(gap, .009) * band(v - .073, .027);
  const cuff = band(v - .012, .009) * band(w - .013, .024);
  const thumb = band(u, .018) * band(v - .029, .014) * band(w - .06, .021);
  const broken = .78 + .31 * Math.sin(230 * across + x * 96) + .21 * Math.cos(168 * v - x * 87);
  return Math.min(1, Math.max(cuff, thumb, webs, joints) * broken);
}

function paintHands(mesh: Mesh, tall: boolean, material: RawShaderMaterial): void {
  const g = mesh.geometry, span = material.uniforms["nearSpan"]?.value as ArrayLike<number> | undefined;
  const p = g.getAttribute("position"), joints = g.getAttribute("joints");
  if (!span || !p || !joints || g.hasAttribute("foam")) return;
  const mask = new Uint8Array(p.count), coord = (v: number) => v * span[1]! + span[0]!;
  for (let i = 0; i < p.count; i++) {
    const j = joints.getX(i) & 127;
    if ((j >= 10 && j < 30) || (j >= 34 && j < 54)) {
      mask[i] = Math.round(255 * foamPatch(coord(p.getX(i)), coord(p.getY(i)), coord(p.getZ(i)), tall));
    }
  }
  g.setAttribute("foam", new BufferAttribute(mask, 1, true));
}

// This body belongs to a resident. Only its two private materials receive the indoor wardrobe.
// Dress the legs down to the ankles and soften the shoes to socks while the resident is in bed.
export function clothes(mesh: Mesh, sleeping: { value: number }, tall: boolean, foam = { value: 0 }, eyelids = { value: 0 }): void {
  for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
    if (!(material instanceof RawShaderMaterial)) continue;
    paintHands(mesh, tall, material);
    material.uniforms["lodFade"] ??= { value: 1 };
    material.uniforms["inBed"] = sleeping;
    material.uniforms["eyelids"] = eyelids;
    material.uniforms["lather"] = foam;
    material.vertexShader = material.vertexShader.replace("void main(){", "in float foam; out vec4 garment; out float palmArea; uniform float inBed;\nvoid main(){")
      .replace("ivec4 j=bones();", `ivec4 j=bones();
        palmArea=(j.x>=10 && j.x<30) || (j.x>=34 && j.x<54) ? foam : 0.;
        garment=vec4(p,j.x>=59 || (j.x==0 && p.y<${tall ? ".94" : ".87"}) ? 1. : 0.);
        ${tall ? "" : `if(inBed>.5 && j.x==3 && p.y>1.31 && p.y<1.47){
          // Fold down the two collar points where they rise beside the neck.
          float lapel=smoothstep(.031,.058,abs(p.x))*(1.-smoothstep(.085,.133,abs(p.x)));
          p.y=mix(p.y,min(p.y,1.364+.12*(p.y-1.348)),lapel);
          p.z-=lapel*max(0.,p.z-.042)*.84;
          // Smooth the beads against the shirt at the front of the neck.
          float band=smoothstep(1.314,1.35,p.y)*(1.-smoothstep(1.383,1.405,p.y));
          p.z-=band*max(0.,p.z-.049)*.82;
        }`}
        if(j.x==61 || j.x==64){
      // The soft sock follows the ankle and rounds off at the toes.
      float toe=smoothstep(.04,.19,p.z);
      float ankle=sign(p.x)*${tall ? ".195" : ".168"};
      p.x=mix(ankle,p.x,.86-.19*toe);
      p.z*=.67;
      p.y=p.y*(1.-.28*toe)+.011*toe;
    }`);
    // These residents are inside the cutaway. Use the same light as the
    // adjacent plaster, even when the missing wall faces the rising sun.
    const home = !!material.uniforms["homeField"];
    material.fragmentShader = material.fragmentShader
      .replace("void main(){", indoorChunk + roomLightChunk + lodFadeChunk + (home ? homeLight : "") + "void main(){ if(lodHidden()) discard;")
      .replace("void main(){", "in vec4 garment; in float palmArea; uniform float lather; uniform float eyelids; uniform float inBed;\nvoid main(){")
      .replace("  fragColor=vec4(cityLight", `  vec3 local=garment.xyz;
  if(eyelids>.5 && local.z>.034 && vKind!=3){
    vec2 eye=vec2(abs(local.x)-.032,local.y-${tall ? "1.638" : "1.548"});
    float cover=1.-smoothstep(.67,1.,length((eye-vec2(0.,.002))/vec2(.027,.018)));
    float crease=eye.y+.002-7.*eye.x*eye.x;
    float blur=max(.00065,fwidth(crease));
    float lash=(1.-smoothstep(.00025,.00095+blur,abs(crease)))*(1.-smoothstep(.011,.018,abs(eye.x)));
    vec3 lid=mix(vec3(.496,.251,.169),vec3(.616,.344,.227),smoothstep(-.012,.003,eye.y));
    lid*=1.-.071*smoothstep(.011,.026,abs(eye.x));
    c=mix(c,lid*(1.-.62*lash),cover);
  }
  if(lather>.001 && palmArea>.01 && vKind==0){
    // A film in bind space stays on the moving fingers. Each cell spans 2.4 mm.
    vec2 cell=vec2(local.x+.35*local.z,local.y+.31*local.z)*417.;
    float seed=fract(sin(dot(floor(cell),vec2(23.9,71.3)))*4573.);
    float ring=abs(length(fract(cell)-.5)-(.16+seed*.25));
    float bubbles=(1.-smoothstep(.02,.116,ring))*(1.-smoothstep(.18,.9,length(fwidth(cell))));
    float broken=.095*sin(local.y*531.+local.z*363.)+.067*sin(local.x*339.+local.z*203.);
    float film=.54+.35*bubbles;
    c=mix(c,vec3(.88,.92,.94),lather*smoothstep(.2,.52,palmArea+broken)*film);
  }
  // A cotton crew neck replaces the day clothes and jewellery below the throat.
  if(inBed>.5 && vKind!=3 && local.y>.823 && local.y<${tall ? "1.495" : "1.469"}){
    float neck=length(vec2(local.x,local.y-${tall ? "1.485" : "1.421"}));
    float opening=mix(.052,.073,smoothstep(-.018,.054,local.z));
    float seam=1.-smoothstep(.004,.008,abs(neck-opening-.005));
    float knit=.017*cos(321.*local.x+local.y*13.)*(1.-smoothstep(.002,.009,fwidth(local.x)));
    vec3 cloth=${tall ? "vec3(.109,.192,.237)" : "vec3(.395,.252,.218)"};
    if(abs(local.x)<.235 || skin<.15){
      float flesh=smoothstep(.015,.102,c.r-c.b)*smoothstep(.18,.58,skin);
      vec3 neckSkin=mix(vec3(.48,.231,.151),c,flesh);
      float shirt=smoothstep(opening-.002,opening+.002,neck);
      N=mix(normalize(vNormal),N,flesh*(1.-shirt));
      c=mix(neckSkin,cloth*(1.+knit-.31*seam),shirt);
    }
  }
  ${tall ? "" : `if(inBed<.5 && local.y>.78 && local.y<.948 && abs(local.x)<.241 && c.b>c.r*1.12 && vKind==0){
    c=vec3(.135,.124,.116)*(.7+dot(c,vec3(.24)));
  }`}
  if(garment.w>.5 && vKind==0){
    float knit=.92+.08*cos(local.y*720.);
    if(inBed>.5 || local.y<.125){
      float stripe=sin(local.x*410.)*sin(local.z*380.);
      vec3 cotton=${tall ? "vec3(.113,.148,.22)" : "vec3(.29,.215,.287)"};
      c=mix(cotton*(1.+stripe*.085),vec3(.54,.51,.46)*knit,1.-smoothstep(.119,.125,local.y));
    }else if(local.y>.126){
      vec3 thread=${tall ? "vec3(.045,.058,.094)" : "vec3(.135,.124,.116)"};
      float waist=smoothstep(.761,.853,local.y);
      c=mix(thread*(.7+dot(c,vec3(.36))*.65),c,.18*(1.-waist));
    }
  }
  ${tall ? `if(vKind==0 && skin>.3 && local.z>.03 && local.y>1.481 && local.y<1.6){
    float jaw=1.-smoothstep(1.553,1.565+abs(local.x)*.59,local.y);
    float lip=1.-smoothstep(.006,.011,abs(local.y-1.566));
    float stubble=fract(sin(dot(floor(local.xy*760.),vec2(23.9,71.3)))*4573.);
    float throat=smoothstep(1.488,1.53,local.y+.23*abs(local.x)+.011*stubble);
    c*=1.-throat*jaw*(.51+stubble*.27)*(1.-lip*(1.-smoothstep(.017,.029,abs(local.x))));
  }` : ""}
  fragColor=vec4(cityLight`)
      .replace(/cityLight\(toScreen\(c\),N,vRoom[^)]*\)/, home
        ? "skyTint(toScreen(c)*(homeLightAt(skyWorld,N)*.89+vec3(.14,.129,.125)))"
        : "skyTint(toScreen(c)*(roomCount>0 ? roomLight(skyWorld,N) : indoorLight(N,false)))");
  }
}

// Round acetate rims in the smaller build's bind coordinates. Follow the head, not the torso.
function roundFrames(material: RawShaderMaterial) {
  const p = new Pieces(), walnut = 0x472e28;
  for (const side of [-1, 1]) {
    p.ring(walnut, side * .032, 1.548, .112, .025, .00165, 0);
    p.box(walnut, side * .063, 1.554, .112, .014, .003, .003);
    p.box(walnut, side * .071, 1.554, .047, .003, .003, .133);
  }
  p.box(walnut, 0, 1.553, .113, .018, .003, .003);
  return p.mesh(material);
}

export class Spectacles {
  private frame?: Mesh;
  private matrix = new Matrix4();
  private turn = new Quaternion();
  private shift = new Vector3();
  private scale = new Vector3(1, 1, 1);

  show(list: Object3D[], material: RawShaderMaterial, item: Pick<TrafficItem, "at" | "turn">, data: Int16Array, size: number): void {
    const frame = this.frame ??= roundFrames(material), head = 54 * 8;
    frame.material = material;
    this.turn.fromArray(data, head).normalize();
    this.shift.fromArray(data, head + 4).multiplyScalar(4 / 32767);
    const c = item.turn[1]! * size, s = item.turn[0]! * size;
    frame.matrixWorld.set(c, 0, s, item.at[0]!, 0, size, 0, item.at[1]!, -s, 0, c, item.at[2]!, 0, 0, 0, 1);
    frame.matrixWorld.multiply(this.matrix.compose(this.shift, this.turn, this.scale));
    list.push(frame);
  }
  dispose(): void { this.frame?.geometry.dispose(); }
}
