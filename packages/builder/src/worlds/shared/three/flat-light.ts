import { DataTexture, LinearFilter, RedFormat, RGFormat, Vector3, Vector4, type IUniform } from "three";
import { crossing, wallAt, type Pair, type Plan } from "./flat-plan.ts";

export const sill = .82;
export const lintel = 2.26;
export const halfWindow = .69;

export function pendants(plan: Plan): Pair[] {
  return plan.zones.map(({ box: b }) => [(b[0]! + b[1]!) / 2, (b[2]! + b[3]!) / 2]);
}

// A small field of diffuse sky and lamp light in plan space. Bake once, stopping at partitions.
// The first two channels keep the direction of the incoming sky for the face and wall wrap.
export function lightField(plan: Plan) {
  const size = 96, data = new Uint8Array(size * size * 4);
  // The ceiling receives reflected light over a large area. Avoid projecting the
  // hard visibility tests at waist level onto the plane above the door lintels.
  const ceiling = new Uint8Array(size * size * 2);
  const corners = plan.walls.map(w => w.start);
  const left = Math.min(...corners.map(p => p[0])), back = Math.min(...corners.map(p => p[1]));
  const width = Math.max(...corners.map(p => p[0])) - left, depth = Math.max(...corners.map(p => p[1])) - back;
  const windows = plan.walls.flatMap(w => w.windows.map(t => {
    const [x, z] = wallAt(w, t, .12);
    return new Vector4(x, z, -w.along[1], w.along[0]);
  }));
  const lamps = pendants(plan);
  const walls = plan.walls.filter(w => !w.outer);
  const sources = [...windows.map(v => [v.x, v.y] as Pair), ...lamps];
  for (let j = 0, i = 0; j < size; j++) for (let k = 0; k < size; k++, i += 4) {
    const p: Pair = [left + width * (k + .5) / size, back + depth * (j + .5) / size];
    let x = 0, z = 0, light = 0, pool = 0, skyDistance = Infinity, bulbDistance = Infinity;
    for (let s = 0; s < sources.length; s++) {
      const q = sources[s]!, dx = q[0] - p[0], dz = q[1] - p[1], d = dx * dx + dz * dz;
      const window = windows[s];
      if (window) skyDistance = Math.min(skyDistance, d);
      else bulbDistance = Math.min(bulbDistance, d);
      if (d > (window ? 72 : 26)) continue;
      if (window && dx * window.z + dz * window.w > .2) continue;
      let visibility = 1;
      for (const w of walls) if (crossing(w, p, q) >= 0) { visibility = .09; break; }
      if (!window) { pool += visibility / (1 + d * .62); continue; }
      const weight = visibility / (1 + d * .16);
      light += weight;
      const scale = weight / Math.sqrt(d + .5);
      x += dx * scale; z += dz * scale;
    }
    ceiling[i / 2] = 184 + 49 * Math.exp(-Math.sqrt(skyDistance) / 5.2);
    ceiling[i / 2 + 1] = 164 + 53 * Math.exp(-Math.sqrt(bulbDistance) / 5.8);
    const length = Math.max(.15, Math.hypot(x, z));
    data[i] = 128 + 126 * x / length;
    data[i + 1] = 128 + 126 * z / length;
    data[i + 2] = 255 * Math.min(1, light * 1.24 / (1 + light * .62));
    data[i + 3] = 255 * Math.min(1, pool);
  }
  const bounce = new DataTexture(ceiling, size, size, RGFormat);
  bounce.minFilter = bounce.magFilter = LinearFilter;
  bounce.needsUpdate = true;
  const field = new DataTexture(data, size, size);
  field.minFilter = field.magFilter = LinearFilter;
  field.needsUpdate = true;
  // Project low furniture to the floor. Raised tables get a much lighter footprint.
  const side = 320, pixels = new Uint8Array(side * side).fill(255);
  for (const f of plan.shade) {
    const radius = Math.hypot(f.w, f.d) + .47;
    const bounds = (value: number, span: number) => Math.min(side, Math.max(0, Math.round(side * value / span)));
    const lo = bounds(f.x - radius - left, width), hi = bounds(f.x + radius - left, width);
    const top = bounds(f.z - radius - back, depth), bottom = bounds(f.z + radius - back, depth);
    for (let j = top; j < bottom; j++) for (let i = lo; i < hi; i++) {
      const dx = left + width * (i + .5) / side - f.x, dz = back + depth * (j + .5) / side - f.z;
      const u = Math.abs(dx * f.sin - dz * f.cos), v = Math.abs(dx * f.cos + dz * f.sin);
      const x = Math.max(0, u - f.w + .015), z = Math.max(0, v - f.d + .015);
      const fall = f.round ? .87 * ((u / f.w) ** 2 + (v / f.d) ** 2) : 80 * (x * x + z * z);
      const k = j * side + i;
      pixels[k] = Math.min(pixels[k]!, 255 * (1 - f.alpha / (1 + fall)));
    }
  }
  const shade = new DataTexture(pixels, side, side, RedFormat);
  shade.minFilter = shade.magFilter = LinearFilter;
  shade.needsUpdate = true;
  return { field, shade, bounce, bounds: new Vector4(left, back, 1 / width, 1 / depth), windows };
}

export class FlatLight {
  readonly uniforms: Record<string, IUniform>;
  readonly lamps = { value: 1 };
  readonly panes = [new Vector4(), new Vector4(), new Vector4()];
  readonly map: ReturnType<typeof lightField>;
  private readonly axis: Vector3;
  private readonly distance = [0, 0, 0];

  constructor(plan: Plan) {
    const { frame, unit, floor } = plan;
    this.map = lightField(plan);
    this.axis = new Vector3(Math.cos(frame.yaw), Math.sin(frame.yaw), 1 / unit);
    this.uniforms = {
      homeCeiling: { value: plan.height }, homeBounce: { value: this.map.bounce },
      homeFeet: { value: Array.from({ length: 4 }, () => new Vector4()) },
      homeLamps: this.lamps, homeShade: { value: this.map.shade }, homeField: { value: this.map.field }, homeBounds: { value: this.map.bounds },
      homeBase: { value: new Vector3(frame.x, floor, frame.z) }, homeAxis: { value: this.axis },
      homeGlass: { value: this.panes },
    };
  }

  // At grazing incidence only a few of the windows can put direct sun beside the viewer.
  update(eye: Pair, sun?: readonly number[], asleep = false): void {
    this.lamps.value = asleep ? 0 : 1;
    const { x, y } = this.axis;
    const sx = sun ? x * sun[0]! + y * sun[2]! : 0, sz = sun ? x * sun[2]! - y * sun[0]! : 0;
    this.distance.fill(Infinity);
    for (const p of this.panes) p.set(0, 0, 0, 0);
    for (const p of this.map.windows) {
      if (sx * p.z + sz * p.w > -.04) continue;
      const d = (eye[0] - p.x) ** 2 + (eye[1] - p.y) ** 2;
      for (let i = 0; i < this.panes.length; i++) if (d < this.distance[i]!) {
        for (let j = this.panes.length - 1; j > i; j--) {
          this.distance[j] = this.distance[j - 1]!;
          this.panes[j]!.copy(this.panes[j - 1]!);
        }
        this.distance[i] = d;
        this.panes[i]!.copy(p);
        break;
      }
    }
  }

  dispose(): void { this.map.field.dispose(); this.map.bounce.dispose(); this.map.shade.dispose(); }
}

export const homeLight = `
uniform vec3 homeBase,homeAxis;
uniform float homeLamps,homeCeiling;
uniform sampler2D homeBounce;
uniform vec4 homeGlass[3],homeBounds;
uniform sampler2D homeField;
vec2 homeXZ(vec2 v){ return vec2(dot(v,homeAxis.xy),dot(v,vec2(-homeAxis.y,homeAxis.x))); }
vec3 homePoint(vec3 v){ v=(v-homeBase)*homeAxis.z; return vec3(homeXZ(v.xz),v.y).xzy; }
float patchAt(vec3 p,vec3 n){
  vec2 s=homeXZ(sunDir.xz);
  float mask=0.;
  for(int i=0;i<3;i++){
    vec4 w=homeGlass[i];
    float facing=-dot(w.zw,s);
    if(facing<=.04) continue;
    vec2 d=p.xz-w.xy;
    float t=dot(d,w.zw)/facing;
    if(t<0. || t>7.) continue;
    float u=abs(dot(d+t*s,vec2(w.w,-w.z)));
    float h=p.y+t*sunDir.y;
    float edge=min(min(${halfWindow} - u, u-.022),min(h-${sill},${lintel}-h));
    float penumbra=.023+.046*t;
    mask=max(mask,smoothstep(-penumbra,penumbra,edge));
  }
  return mask*max(0.,dot(n,sunDir))*smoothstep(.015,.16,sunDir.y);
}
vec3 homeLightAt(vec3 point,vec3 N){
  vec3 p=homePoint(point);
  vec2 tex=(p.xz-homeBounds.xy)*homeBounds.zw;
  float day=1.-clamp(nightGlow,0.,1.);
  if(p.y>homeCeiling-.008 && N.y<-.9){
    vec2 bounce=texture(homeBounce,tex).rg;
    vec3 night=mix(vec3(.277,.27,.273)*bounce.x,vec3(1.,.817,.653)*bounce.y,homeLamps);
    return mix(night,vec3(1.,.998,1.)*bounce.x,day);
  }
  vec4 field=texture(homeField,tex);
  vec2 n=homeXZ(N.xz);
  float key=clamp(.65+.37*dot(n,field.xy*2.-1.)+.18*N.y,.18,1.);
  vec3 bounce=vec3(.342,.312,.286)*(.9+.1*N.y);
  vec3 sky=vec3(.95,1.,1.09)*key*(.09+1.26*field.z);
  float direct=patchAt(p,N)*smoothstep(.035,.22,field.z);
  vec3 beam=vec3(.94,.775,.535)*direct*clamp(sunGrade.x,0.,1.);
  vec3 lamp=vec3(1.,.686,.398)*pow(field.w,.81)*(.91+.14*N.y);
  float shade=smoothstep(2.1,2.28,p.y)*smoothstep(.87,.99,field.w);
  lamp+=vec3(.98,.62,.26)*shade;
  // Street light still reaches the room through the glass after the lamps are off.
  vec3 street=vec3(.196,.187,.178)+vec3(.296,.29,.286)*field.z*(.36+.64*key);
  return mix(street+lamp*homeLamps*1.06,bounce+sky+beam,day);
}`;
