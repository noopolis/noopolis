import { BufferAttribute, Matrix4, Quaternion, RawShaderMaterial, Vector3, type Mesh, type Object3D } from "three";
import { headShade, headShadeChunk } from "./head-shade.ts";
import { indoorChunk, lodFadeChunk } from "./shader-chunks.ts";
import { roomLightChunk } from "./room-light-chunks.ts";
import { homeLight } from "./flat-light.ts";
import { lidDeclare, lidFragment, lidVertex, measureLids, toneDeclare } from "./flat-lids.ts";
import { nightFragment, nightVertex } from "./flat-night.ts";
import { flatSock } from "./flat-socks.ts";
import { Pieces } from "./flat-utensils.ts";
import type { ResidentMetrics } from "./library/near.ts";
import type { HomeResident } from "./library/split.ts";
import { mattressTop } from "./flat-furniture.ts";
import type { SeatSurfaces } from "../layout/index.ts";
import type { TrafficItem } from "./scene-input.ts";

// Seeking can rebuild the room while both bodies stay loaded. Use the same
// lamp switch and light map as the room that supplies their faces.
export function shareRoomLight(mesh: Mesh, room: RawShaderMaterial): void {
  const light = room.uniforms;
  if (!light.homeField) return;
  for (const layer of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
    if (!(layer instanceof RawShaderMaterial) || layer.uniforms.homeField === light.homeField) continue;
    for (const key in light) if (key.startsWith("home")) layer.uniforms[key] = light[key]!;
  }
}

export interface ApparelStyle {
  readonly metrics: ResidentMetrics;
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

// Sleep shirts: his and hers.
const shirts = ["vec3(.109,.192,.237)", "vec3(.395,.252,.218)"] as const;

// This body belongs to a resident. Only its two private materials receive the indoor wardrobe.
// Seat height, front and contact amount in the frame used by the posed skirt.
// A reading spot is .18 plan units inside the foot of the bed.
export function skirtSeat(out: Vector3, surfaces: SeatSurfaces | undefined, metre: number, scale: number): void {
  if (!surfaces || !scale) { out.set(0, 0, 0); return; }
  const { floor = 0, front, settled = 1 } = surfaces;
  const cushion = front !== undefined, bed = !cushion && floor > 0;
  if (!cushion && !bed) { out.set(0, 0, 0); return; }
  out.set((floor + (bed ? mattressTop : .42) * metre) / scale, (front ?? .18) / scale, settled);
}

// Dress the legs down to the ankles and soften the shoes to socks while the resident is in bed.
// `own`: clothes made for this resident (flat-body.ts) have their day colours in the picture and tell trousers from sweater themselves.
export function clothes(mesh: Mesh, sleeping: { value: number }, tall: boolean, foam = { value: 0 }, eyelids = { value: 0 }, style?: ApparelStyle, face = style?.metrics, own = false, air = { value: 0 }): void {
  const m = style?.metrics, ratio = m?.ratio ?? 1;
  const hipY = num((tall ? .94 : .87) * ratio), ankleX = num(m?.ankleX ?? (tall ? .195 : .168));
  const shirtCloth = style ? vec3(style.shirt) : shirts[tall ? 0 : 1];
  const pantCloth = style ? vec3(style.pant) : (tall ? "vec3(.113,.148,.22)" : "vec3(.29,.215,.287)");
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
  const awakeLower = style || own ? "" : `else if(local.y>.126){
      vec3 thread=${tall ? "vec3(.045,.058,.094)" : "vec3(.135,.124,.116)"};
      float waist=smoothstep(.761,.853,local.y);
      c=mix(thread*(.7+dot(c,vec3(.36))*.65),c,.18*(1.-waist));
    }`;
  const lowerCond = style ? "if(inBed>.5){" : "if(inBed>.5 || local.y<.125){";
  const maraJeans = style || own || tall ? "" : `if(inBed<.5 && local.y>.78 && local.y<.948 && abs(local.x)<.241 && c.b>c.r*1.12 && vKind==0){
    c=vec3(.135,.124,.116)*(.7+dot(c,vec3(.24)));
  }`;
  const julianStubble = style || !tall ? "" : `if(vKind==0 && skin>.3 && local.z>.03 && local.y>1.481 && local.y<1.6){
    float jaw=1.-smoothstep(1.553,1.565+abs(local.x)*.59,local.y);
    float lip=1.-smoothstep(.006,.011,abs(local.y-1.566));
    float stubble=fract(sin(dot(floor(local.xy*760.),vec2(23.9,71.3)))*4573.);
    float throat=smoothstep(1.488,1.53,local.y+.23*abs(local.x)+.011*stubble);
    c*=1.-throat*jaw*(.51+stubble*.27)*(1.-lip*(1.-smoothstep(.017,.029,abs(local.x))));
  }`;
  const span = [mesh.material].flat().map((each) => (each as RawShaderMaterial).uniforms?.["nearSpan"]?.value as ArrayLike<number> | undefined)[0];
  const shut = face && span && measureLids(mesh.geometry, span, face);
  for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
    if (!(material instanceof RawShaderMaterial)) continue;
    paintHands(mesh, tall, material);
    material.uniforms["lodFade"] ??= { value: 1 };
    material.uniforms["inBed"] = sleeping;
    material.uniforms["eyelids"] = eyelids;
    material.uniforms["lather"] = foam;
    material.uniforms["air"] = air;
    Object.assign(material.uniforms, headShade);
    material.vertexShader = material.vertexShader.replace("void main(){", `in float foam; out vec4 garment; out float palmArea; uniform float inBed; uniform float air;\n${shut ? lidVertex(shut) : ""}void main(){`)
      .replace("ivec4 j=bones();", `ivec4 j=bones();
        // The ribs widen with the breath, most at the front.
        if(air>0.) p+=vec3(sign(p.x)*.0022*smoothstep(.04,.13,abs(p.x)),0.,.0055*smoothstep(-.02,.1,p.z))*air*smoothstep(${tall ? "1.06,1.24" : "1.,1.17"},p.y)*(1.-smoothstep(${tall ? "1.36,1.46" : "1.29,1.39"},p.y))*(1.-smoothstep(.17,.21,abs(p.x)));
        palmArea=(j.x>=10 && j.x<30) || (j.x>=34 && j.x<54) ? foam : 0.;
        garment=vec4(p,j.x>=59 || (j.x==0 && p.y<${hipY}) ? 1. : 0.);
        ${own ? `// Soft cloth lies a little flatter under the duvet, but not at the wrists and the bare neck.
        if(inBed>.5 && normal.z>-.9) p-=unfold(normal.xy)*.008${tall ? "" : "*smoothstep(.76,.93,p.y)"}*(1.-smoothstep(.36,.42,abs(p.x)))*max(smoothstep(.08,.13,abs(p.x)),1.-smoothstep(1.12,1.2,p.y));` : ""}
        ${own && !tall ? `// Leave room between the two layers when the hips pull the front hem apart.
        if(inBed>.5 && uv.y>.8 && abs(uv.x-.5)<.2){
          float lining=smoothstep(.491,.529,p.y)*(1.-smoothstep(.573,.64,p.y));
          p.z-=.021*lining*(1.-smoothstep(.052,.13,abs(p.x)))*smoothstep(.098,.146,p.z);
        }` : ""}
        ${shut && face ? nightVertex(face) : ""}
        ${hatVert}
        ${own && !tall ? flatSock : ""}${sockCond}
      // The soft sock follows the ankle and rounds off at the toes.
      float toe=smoothstep(.04,.19,p.z);
      float ankle=sign(p.x)*${ankleX};
      p.x=mix(ankle,p.x,.86-.19*toe);
      p.z*=.67;
      p.y=p.y*(1.-.28*toe)+.011*toe;
    }${shut ? "shutLid(j.x,p,n);" : ""}`);
    if (own && !tall) material.vertexShader = material.vertexShader
      .replace("void body(", "uniform vec3 hemSeat; float rearHem; void body(")
      .replace("stretched(P);", `stretched(P);
        if(hemSeat.z>0. && rearHem>0.){
          // Spread the back of the skirt on the cushion, easing it back from the lip.
          float d=max(0.,P.z-hemSeat.y+.088);
          P.z-=rearHem*d*d/(d+.088);
          P.y+=rearHem*.99*max(0.,hemSeat.x+.003-P.y);
        }`)
      .replace("body(p,n,j,weights,P,N);", `rearHem=0.;
        if(hemSeat.z>0. && inBed<.5 && uv.y>.58 && (uv.y<.752 || abs(uv.x-.5)<.21)){
          vec3 bind=position.xyz*nearSpan.y+nearSpan.x;
          rearHem=hemSeat.z*smoothstep(.424,.451,bind.y)*(1.-smoothstep(.60,.695,bind.y))*(1.-smoothstep(-.007,.123,bind.z));
        }
        body(p,n,j,weights,P,N);`);
    if (shut) material.vertexShader = material.vertexShader.replace("nearBody(p,j,P,N);", "nearBody(p,j,P,N); if(vKind==0 || vKind==4) vStrand=lid;");
    // These residents are inside the cutaway. Use the same light as the
    // adjacent plaster, even when the missing wall faces the rising sun.
    const home = !!material.uniforms["homeField"];
    material.fragmentShader = material.fragmentShader
      .replace("void main(){", indoorChunk + roomLightChunk + lodFadeChunk + headShadeChunk + (home ? homeLight : "") + "void main(){ if(lodHidden()) discard;")
      .replace("void main(){", "in vec4 garment; in float palmArea; uniform float lather; uniform float eyelids; uniform float inBed;\n" + (shut ? lidDeclare(shut) + toneDeclare(shut) : "") + "\nvoid main(){")
      .replace("  fragColor=vec4(cityLight", `  vec3 local=garment.xyz;
${shut ? lidFragment(shut) : ""}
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
  ${own && !tall ? `// The same cloth continues below the waist to the hem of the skirt.
  if(inBed>.5){
    vec3 nightshirt=${shirtCloth};
    vec3 leggings=vec3(.235,.176,.207);
    // Only the heel spike occupies this pair of islands.
    if(vKind==0 && vUv.y>.125 && vUv.y<.17 && abs(vUv.x-.5)>.20 && abs(vUv.x-.5)<.2355) discard;
    if(vUv.x<.012 && abs(vUv.y-.521)<.011 && local.y>1.36 && local.y<1.4) discard;
    // The leg islands flank the inside of the hem on both texture maps.
    if(vKind==0 && vUv.y>.752 && w.z>.5){
      N=normalize(vNormal);
      c=abs(vUv.x-.5)>.21 ? leggings : nightshirt*.92;
    }else if(vKind==0 && w.z>.5){
      N=normalize(vNormal);
      c=vUv.y<.28 ? leggings : nightshirt;
    }else if(vKind!=3 && local.y>.5){
      if(skin<.15) N=normalize(vNormal);
      c=mix(nightshirt,c,smoothstep(.15,.5,skin));
      // Replace the shadow of the pearls with the surrounding skin tone.
      if(skin>.3 && abs(local.x)<.12 && local.y>1.2 && local.y<1.43) c=mix(vec3(.5,.3,.18),c,smoothstep(.15,.52,c.r))*vec3(1.12,1.22,1.4);
    }
  }` : own ? `if(inBed>.5 && vKind!=3 && w.z<.5 && local.y>.5){
    float knit=.017*cos(321.*local.x+local.y*13.)*(1.-smoothstep(.002,.009,fwidth(local.x)));
    c=mix(${shirtCloth}*(1.+knit)*mix(vec3(.26,.22,.2),vec3(1.),cavity*cavity),c,smoothstep(.15,.5,skin));
  }` : ""}
  ${shut && face ? nightFragment(face, shirtCloth) : ""}
  ${maraJeans}
  ${own && !tall ? `if(vKind==0 && local.y<.125 && (garment.w>.5 || (inBed>.5 && w.z>.5))){
    c=mix(c,vec3(.54,.51,.46)*(.92+(inBed>.5 ? .021 : .08)*cos(local.y*720.)),1.-smoothstep(.119,.125,local.y));
  }` : `if(${own ? "(inBed>.5 && w.z>.5 || garment.w>.5 && local.y<.125)" : "garment.w>.5"} && vKind==0){
    float knit=.92+.08*cos(local.y*720.);
    ${lowerCond}
      float stripe=sin(local.x*410.)*sin(local.z*380.);
      vec3 cotton=${pantCloth};
      c=mix(${own ? "inBed<.5 ? c : " : ""}cotton*(1.+stripe*.085),vec3(.54,.51,.46)*knit,1.-smoothstep(.119,.125,local.y));
    }${awakeLower}
  }`}
  ${julianStubble}
  fragColor=vec4(cityLight`)
      .replace(/cityLight\(toScreen\(c\),N,vRoom[^)]*\)/, home
        ? "skyTint(toScreen(c)*headShadow(skyWorld,N)*(homeLightAt(skyWorld,N)*.89+vec3(.14,.129,.125)))"
        : "skyTint(toScreen(c)*headShadow(skyWorld,N)*(roomCount>0 ? roomLight(skyWorld,N) : indoorLight(N,false)))");
  }
}

// Bare hands take the light as the face does (heads/light.ts): a lighter and a darker side, and a little shine of the skin.
const handLight = (light: "homeLightAt" | "roomLight", own: boolean): string => `vec3 handLight(vec3 P,vec3 N,float bare){
  vec3 light=${light}(P,N);
  if(bare<=0.) return light;
  vec3 V=normalize(skyEye.xyz-P);
  float shine=skyEye.w>.5 ? .14*pow(max(dot(N,normalize(V+headLamp)),0.),14.) : 0.;
  vec3 lit=light*(1.+shine)+.3*(light-${light}(P,-N));
  // The jumper multiplies screen colour by light. Lift dim daylight, but keep the
  // lamp's warm channels and contrast in the same proportion as the room.
  ${own && light === "homeLightAt" ? `float lamp=clamp(nightGlow,0.,1.)*homeLamps;
  // Ease the change of colour space without dimming the skin at dusk.
  lit=mix(toScreen(max(lit,vec3(0.)))*.8,lit*.9,lamp)+.68*lamp*(1.-lamp);` : ""}
  return mix(light,lit,bare);
}
void main(){`;
/** The head, the hair and the bare neck above `cut` (metres) leave dot by dot as `gone` goes to 1: a real head takes their place (heads/).
 *  In bed the stiff collar above `collar` goes too: it would stand in the air beside a turned head. */
export function giveWay(mesh: Mesh, gone: { value: number }, cut: number, collar = 9, ownHands = false, tall = false): void {
  for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
    if (!(material instanceof RawShaderMaterial)) continue;
    material.uniforms["gone"] = gone;
    const light = material.uniforms["homeField"] ? "homeLightAt" : "roomLight";
    material.vertexShader = material.vertexShader.replace("void main(){", "out float headShare;\nvoid main(){")
      .replace("palmArea=(j.x", "headShare=0.; for(int i=0;i<4;i++) { if(j[i]>=54 && j[i]<=58) headShare+=weights[i]; else if(j[i]>=10 && j[i]<30 || j[i]>=34 && j[i]<54) headShare-=weights[i]; }\n        palmArea=(j.x");
    material.fragmentShader = material.fragmentShader.replace("void main(){", "in float headShare; uniform float gone; float bare=0.;\n" + handLight(light, ownHands))
      .replace(`${light}(skyWorld,N)`, "handLight(skyWorld,N,bare)")
      .replace("  vec3 local=garment.xyz;", `  vec3 local=garment.xyz;
  float dots=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  if(gone>dots && (headShare>.5 || (skin>.3 ? local.y>${cut.toFixed(3)}+.01*(dots-.5) : w.x>.5))) discard;
  if(inBed*gone>.5 && skin<.3 && local.y>${collar.toFixed(3)}) discard;
  if(skin>.3) bare=gone*clamp(-headShare*2.-.6,0.,1.);
  c*=mix(vec3(1.),${ownHands ? tall ? "vec3(1.,.96,1.)" : "vec3(.97,.87,.94)" : "vec3(.78)"},bare); // match the hands to the face`);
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

/** Where the rims of glasses made to measure sit on the body at rest: half their distance, height, depth, radius. Their shadow on the face reads it too. */
export const fittedRims = [.0312, 1.5455, .1015, .0222] as const;

// The same pair for a real head: smaller rims close to the face. Each arm is one curve from the rim round the hinge to behind the ear.
function fittedFrames(material: RawShaderMaterial) {
  const p = new Pieces(), walnut = 0x472e28, [x, y, z, r] = fittedRims;
  for (const side of [-1, 1]) {
    p.ring(walnut, side * x, y, z, r, .00135, 0);
    p.wire(walnut, [[.0502, 1.5564, .1012], [.0572, 1.5563, .1008], [.0632, 1.5557, .0982], [.0668, 1.5552, .092], [.0694, 1.5549, .076], [.0732, 1.5546, .046], [.0765, 1.5542, .018],
      [.0778, 1.5528, -.002], [.077, 1.5475, -.0155], [.0752, 1.539, -.0245]].map(([a, b, c]) => [side * a!, b!, c!]), .00145);
  }
  p.wire(walnut, [[-.0098, 1.5508, .1022], [-.005, 1.5533, .1036], [0, 1.5541, .1041], [.005, 1.5533, .1036], [.0098, 1.5508, .1022]], .00135);
  return p.mesh(material);
}

export class Spectacles {
  private frame?: Mesh;
  private fitted?: Mesh;
  private matrix = new Matrix4();
  private turn = new Quaternion();
  private shift = new Vector3();
  private scale = new Vector3(1, 1, 1);

  show(list: Object3D[], material: RawShaderMaterial, item: Pick<TrafficItem, "at" | "turn">, data: Int16Array, size: number, real = false): void {
    const frame = real ? this.fitted ??= fittedFrames(material) : this.frame ??= roundFrames(material), head = 54 * 8;
    frame.material = material;
    this.turn.fromArray(data, head).normalize();
    this.shift.fromArray(data, head + 4).multiplyScalar(4 / 32767);
    const c = item.turn[1]! * size, s = item.turn[0]! * size;
    frame.matrixWorld.set(c, 0, s, item.at[0]!, 0, size, 0, item.at[1]!, -s, 0, c, item.at[2]!, 0, 0, 0, 1);
    frame.matrixWorld.multiply(this.matrix.compose(this.shift, this.turn, this.scale));
    list.push(frame);
  }
  dispose(): void { this.frame?.geometry.dispose(); this.fitted?.geometry.dispose(); }
}

// Calm cotton night T-shirt and pyjama trouser pairs (linear RGB).
const nightwear: readonly (readonly [readonly [number, number, number], readonly [number, number, number]])[] = [
  [[.14, .21, .27], [.10, .14, .20]],
  [[.34, .24, .22], [.22, .17, .20]],
  [[.19, .26, .23], [.13, .17, .17]],
  [[.28, .25, .21], [.17, .16, .15]],
  [[.22, .20, .28], [.14, .14, .20]],
  [[.32, .29, .25], [.16, .19, .23]],
];
const nightPair = (id: string) => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return nightwear[(h >>> 0) % nightwear.length]!;
};
export const nightStyle = (home: HomeResident | undefined, metrics: ResidentMetrics | undefined): ApparelStyle | undefined => {
  if (!home || !metrics) return;
  const [shirt, pant] = nightPair(home.id);
  return { metrics, hair: home.hair, shirt, pant };
};
