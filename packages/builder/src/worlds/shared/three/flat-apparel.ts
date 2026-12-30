import { BufferAttribute, Matrix4, Quaternion, RawShaderMaterial, Vector3, type Mesh, type Object3D } from "three";
import { indoorChunk, lodFadeChunk } from "./shader-chunks.ts";
import { roomLightChunk } from "./room-light-chunks.ts";
import { homeLight } from "./flat-light.ts";
import { Pieces } from "./flat-utensils.ts";
import type { ResidentMetrics } from "./library/near.ts";
import type { TrafficItem } from "./scene-input.ts";

export interface ApparelStyle {
  readonly metrics: ResidentMetrics;
  readonly skin: readonly [number, number, number];
  readonly hair: readonly [number, number, number];
  readonly shirt: readonly [number, number, number];
  readonly pant: readonly [number, number, number];
}

const vec3 = ([r, g, b]: readonly [number, number, number], k = 1): string =>
  `vec3(${(r * k).toFixed(3)},${(g * k).toFixed(3)},${(b * k).toFixed(3)})`;
const num = (v: number): string => v.toFixed(4);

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
export function clothes(mesh: Mesh, sleeping: { value: number }, tall: boolean, foam = { value: 0 }, eyelids = { value: 0 }, style?: ApparelStyle): void {
  const m = style?.metrics, ratio = m?.ratio ?? 1;
  const hipY = num((tall ? .94 : .87) * ratio), ankleX = num(m?.ankleX ?? (tall ? .195 : .168));
  const eyeX = num(m?.eyeX ?? .032), eyeY = num(m ? m.eyeY - .0015 * ratio : (tall ? 1.638 : 1.548));
  const eyeZMin = num(m ? m.eyeZ - .048 : .034);
  const eyeRx = num(m ? m.eyeRx * 1.02 : .027), eyeRy = num(m ? m.eyeRy * .92 : .018);
  const lashW = num(.012 * (m ? m.eyeRx / .027 : 1)), lashOut = num(.020 * (m ? m.eyeRx / .027 : 1));
  const lidBase = style ? `(${vec3(style.skin)}*vInk[0])` : "";
  const lidDark = style ? `(${lidBase}*.98)` : "vec3(.496,.251,.169)";
  const lidLight = style ? `(${lidBase}*1.18)` : "vec3(.616,.344,.227)";
  const neckY = m?.neckY ?? (tall ? 1.495 : 1.429);
  const chinSafe = m ? m.eyeY - (tall ? .138 : .122) * ratio : neckY;
  const colCap = m ? Math.min(neckY, chinSafe) - .016 * ratio : neckY - .016;
  const neckZ = m ? m.eyeZ - .065 * ratio : .02;
  const neckCtr = num(m ? colCap - .004 * ratio : (tall ? 1.485 : 1.421));
  const neckMax = num(m ? Math.min(m.eyeY - (m.child ? .115 : .075), chinSafe + .018 * ratio) : (tall ? 1.495 : 1.469));
  const hipLow = num(m ? .81 * ratio : .823);
  const neckScale = m?.child ? ".88" : "1.";
  const shirtCloth = style ? vec3(style.shirt) : (tall ? "vec3(.109,.192,.237)" : "vec3(.395,.252,.218)");
  const pantCloth = style ? vec3(style.pant) : (tall ? "vec3(.113,.148,.22)" : "vec3(.29,.215,.287)");
  const neckSkinRgb = style ? `(${lidBase}*.96)` : "vec3(.48,.231,.151)";
  const collarVert = style
    ? `if(inBed>.5 && ((j.x>=1 && j.x<=5) || ((j.x==6 || j.x==30) && abs(p.x)<${num(.16 * ratio)})) && p.y>${hipLow}){
          float origY=p.y;
          // Lay standing collars, lapels, hood rims and scarves down below the neckline, keeping the bare central neck connected.
          float colCap=${num(colCap)};
          float nr=length(vec2(p.x,p.z-${num(neckZ)}));
          float collarOut=smoothstep(${num(.046 * ratio)},${num(.062 * ratio)},nr);
          if(p.y>colCap) p.y=mix(min(p.y,${num(neckY + .004 * ratio)}),colCap,collarOut);
          // Flatten lapels, ties, necklaces, zip collars and chest straps against the torso.
          float upper=smoothstep(${num(colCap - .18 * ratio)},${num(colCap - .04 * ratio)},origY);
          float maxZ=mix(${num(.085 * ratio)},${num(.026 * ratio)},upper);
          if(p.z>maxZ) p.z=mix(p.z,maxZ,smoothstep(${num(colCap - .22 * ratio)},${num(colCap - .08 * ratio)},origY));
          // Flatten backpacks and rear hoods cleanly into the back.
          float minZ=${num(-.095 * ratio)};
          if(p.z<minZ) p.z=minZ;
        } else if(inBed>.5 && j.x==54 && j.y>=2 && j.y<=5 && weights.y>.10 && p.y<${num(chinSafe)}){
          float pull=smoothstep(${num(chinSafe)},${num(colCap)},p.y);
          vec2 off=vec2(p.x,p.z-${num(neckZ)});
          float r=length(off), maxR=${num(.050 * ratio)};
          if(r>maxR){ off*=mix(1.,maxR/r,pull); p.x=off.x; p.z=${num(neckZ)}+off.y; }
          if(p.y>${num(colCap)}) p.y=mix(p.y,${num(colCap)},pull*weights.y*smoothstep(${num(.046 * ratio)},${num(.060 * ratio)},r));
        }`
    : tall ? "" : `if(inBed>.5 && j.x==3 && p.y>1.31 && p.y<1.47){
          // Fold down the two collar points where they rise beside the neck.
          float lapel=smoothstep(.031,.058,abs(p.x))*(1.-smoothstep(.085,.133,abs(p.x)));
          p.y=mix(p.y,min(p.y,1.364+.12*(p.y-1.348)),lapel);
          p.z-=lapel*max(0.,p.z-.042)*.84;
          // Smooth the beads against the shirt at the front of the neck.
          float band=smoothstep(1.314,1.35,p.y)*(1.-smoothstep(1.383,1.405,p.y));
          p.z-=band*max(0.,p.z-.049)*.82;
        }`;
  const hatVert = m?.hatted
    ? `if(inBed>.5 && j.x==54 && p.y>${num(m.eyeY + .026)}){
          float dy=clamp((p.y-${num(m.eyeY + .018)})/.116,0.,.96);
          float brim=smoothstep(${num(m.eyeY + .026)},${num(m.eyeY + .048)},p.y);
          float maxX=.092*sqrt(max(.08,1.-dy*dy*.82));
          if(abs(p.x)>maxX) p.x=mix(p.x,sign(p.x)*maxX,brim);
          float dx=clamp(p.x/.092,-.95,.95);
          float domeZ=${num(m.eyeZ - .074)}+.102*sqrt(max(0.,1.-dy*dy*.82-dx*dx*.68));
          if(p.z>domeZ) p.z=mix(p.z,domeZ,brim);
          float crownY=${num(m.eyeY + .128)}-.014*dx*dx;
          if(p.y>crownY) p.y=mix(p.y,crownY,brim);
        }`
    : "";
  const hatFrag = m?.hatted && style
    ? `  if(inBed>.5 && vKind==0 && skin<.35 && local.y>${num(m.eyeY - .015)} && (w.x>.12 || local.y>${num(m.eyeY + .026)})){
    float strand=.82+.28*sin(local.x*340.+local.z*190.)*.5+.14*fract(sin(dot(floor(local.xz*420.),vec2(23.9,71.3)))*4573.);
    float crown=.84+.24*smoothstep(${num(m.eyeY + .026)},${num(m.eyeY + .095)},local.y);
    c=${vec3(style.hair)}*strand*crown;
    N=normalize(vNormal);
  }`
    : "";
  const sockCond = style ? "if(inBed>.5 && (j.x==61 || j.x==64)){" : "if(j.x==61 || j.x==64){";
  const awakeLower = style ? "" : `else if(local.y>.126){
      vec3 thread=${tall ? "vec3(.045,.058,.094)" : "vec3(.135,.124,.116)"};
      float waist=smoothstep(.761,.853,local.y);
      c=mix(thread*(.7+dot(c,vec3(.36))*.65),c,.18*(1.-waist));
    }`;
  const lowerCond = style ? "if(inBed>.5){" : "if(inBed>.5 || local.y<.125){";
  const maraJeans = style || tall ? "" : `if(inBed<.5 && local.y>.78 && local.y<.948 && abs(local.x)<.241 && c.b>c.r*1.12 && vKind==0){
    c=vec3(.135,.124,.116)*(.7+dot(c,vec3(.24)));
  }`;
  const julianStubble = style || !tall ? "" : `if(vKind==0 && skin>.3 && local.z>.03 && local.y>1.481 && local.y<1.6){
    float jaw=1.-smoothstep(1.553,1.565+abs(local.x)*.59,local.y);
    float lip=1.-smoothstep(.006,.011,abs(local.y-1.566));
    float stubble=fract(sin(dot(floor(local.xy*760.),vec2(23.9,71.3)))*4573.);
    float throat=smoothstep(1.488,1.53,local.y+.23*abs(local.x)+.011*stubble);
    c*=1.-throat*jaw*(.51+stubble*.27)*(1.-lip*(1.-smoothstep(.017,.029,abs(local.x))));
  }`;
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
        garment=vec4(p,j.x>=59 || (j.x==0 && p.y<${hipY}) ? 1. : 0.);
        ${collarVert}
        ${hatVert}
        ${sockCond}
      // The soft sock follows the ankle and rounds off at the toes.
      float toe=smoothstep(.04,.19,p.z);
      float ankle=sign(p.x)*${ankleX};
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
  if(eyelids>.5 && ${style ? `(vKind==4 || (vKind==0 && local.z>${eyeZMin}))` : `local.z>${eyeZMin} && vKind!=3`}){
    vec2 eye=vec2(abs(local.x)-${eyeX},local.y-${eyeY});
    float cover=${style ? `vKind==4 ? 1. : 1.-smoothstep(.48,1.,length(eye/vec2(${eyeRx},${eyeRy})))` : `1.-smoothstep(.67,1.,length((eye-vec2(0.,.002))/vec2(${eyeRx},${eyeRy})))`};
    float crease=eye.y+${num(style ? .0035 * ratio : .002)}-${num(style ? 6.2 / ratio : 7)}*eye.x*eye.x;
    float blur=max(.00065,fwidth(crease));
    float lash=(1.-smoothstep(.00025,.00095+blur,abs(crease)))*(1.-smoothstep(${lashW},${lashOut},abs(eye.x)));
    vec3 lid=mix(${lidDark},${lidLight},smoothstep(${num(style ? -.010 * ratio : -.012)},${num(style ? .008 * ratio : .003)},eye.y));
    lid*=1.-.06*smoothstep(${lashW},${num(.026 * (m ? m.eyeRx / .027 : 1))},abs(eye.x));
    ${style ? "N=normalize(mix(N,normalize(vNormal),cover));" : ""}
    c=mix(c,lid*(1.-${style ? ".68" : ".62"}*lash),cover);
  }
  ${hatFrag}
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
  if(inBed>.5 && ${style ? "vKind==0" : "vKind!=3"} && local.y>${hipLow} && local.y<${neckMax}){
    float neck=length(vec2(local.x,local.y-${neckCtr}));
    float opening=mix(.052,.073,smoothstep(-.018,.054,local.z))*${neckScale};
    float seam=1.-smoothstep(.004,.008,abs(neck-opening-.005));
    float knit=.017*cos(321.*local.x+local.y*13.)*(1.-smoothstep(.002,.009,fwidth(local.x)));
    vec3 cloth=${shirtCloth};
    if(abs(local.x)<.235 || skin<.15){
      float flesh=smoothstep(.015,.102,c.r-c.b)*smoothstep(.18,.58,skin);
      vec3 neckSkin=mix(${neckSkinRgb},c,flesh);
      float shirt=smoothstep(opening-.002,opening+.002,neck)${style ? `*(1.-smoothstep(${num(colCap + .002 * ratio)},${num(colCap + .018 * ratio)},local.y))` : ""};
      N=mix(normalize(vNormal),N,${style ? "mix(.22,flesh,1.-shirt)" : "flesh*(1.-shirt)"});
      c=mix(neckSkin,cloth*(1.+knit-.31*seam),shirt);
    }
  }
  ${maraJeans}
  if(garment.w>.5 && vKind==0){
    float knit=.92+.08*cos(local.y*720.);
    ${lowerCond}
      float stripe=sin(local.x*410.)*sin(local.z*380.);
      vec3 cotton=${pantCloth};
      c=mix(cotton*(1.+stripe*.085),vec3(.54,.51,.46)*knit,1.-smoothstep(.119,.125,local.y));
    }${awakeLower}
  }
  ${julianStubble}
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
