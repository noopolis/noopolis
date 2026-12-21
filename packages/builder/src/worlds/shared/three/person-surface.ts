import type { CityMesh } from "./city-mesh.ts";
import type { Point } from "../layout/index.ts";

const mound = (v: number, center: number, spread: number): number => Math.exp(-(((v - center) / spread) ** 2));

/** The right edge of atlas tile zero holds grain, clear of the plain samples in the centre and corner. Negative metalness selects skin, hair or cloth. */
export function finishPerson(mesh: CityMesh, kind: "head" | "face" | "hair" | "body", coordinates?: WeakMap<Point, Point>): void {
  if (mesh.surfaceData) return;
  const data = new Float32Array(mesh.vertexCount * 4);
  let cursor = 0;
  const add = (point: Point): void => {
    const [x = 0, y = 0, z = 0] = coordinates?.get(point) ?? point;
    const k = cursor * 6 + 3, v = mesh.vertices, slot = v[k + 1]! < 0 ? v[k]! : 0;
    let rough = .87, finish = -3, u = (z + x * .58) * 3, h = y * 7;
    if (kind === "hair" || slot === 2) {
      rough = .36 + .09 * Math.sin(230 * z + 82 * x);
      finish = -2;
      u = 7 * z + 4 * x + 1.1 * y;
      h = y * 2;
    } else if (kind === "face" && slot === 1 && y < .88 && Math.abs(z) <= .026) {
      rough = .42;
      finish = -5;
    } else if (slot === 1) {
      const side = Math.abs(z), face = kind === "head" || kind === "face";
      const front = face ? Math.max(0, Math.min(1, (x - .018) / .05)) : 0;
      const cheek = mound(y, .896, .017) * mound(side, .041, .023);
      const nose = mound(y, .893, .009) * mound(side, .005, .012);
      const under = mound(y, .911, .006) * mound(side, .03, .016);
      const ear = face && side > .068 ? mound(y, .913, .021) : 0;
      finish = -1 - Math.min(.72, front * (.6 * cheek + .46 * nose - .32 * under) + .42 * ear);
      const scalp = face ? .14 * Math.max(0, Math.min(1, (y - .955) / .04)) : 0;
      rough = .61 + scalp - front * (.25 * nose + .09 * cheek) - .055 * mound(y, .945, .017);
    } else if (kind === "face") {
      rough = slot === 8 ? .15 : .5;
      finish = -4;
    }
    data.set([u, h, rough, finish], cursor++ * 4);
  };
  for (const { points } of mesh.faces) for (let i = 1; i + 1 < points.length; i++) {
    add(points[0]!);
    add(points[i]!);
    add(points[i + 1]!);
  }
  mesh.surfaceData = data;
}

export const personFragment = `
vec3 personColour(vec3 shade,vec3 n,vec3 eye,vec4 f,sampler2D atlas,float glow){
  vec2 tex=(vec2(41.,2.)+fract(f.xy*vec2(2.7,1.))*vec2(22.,28.))/vec2(256.,128.);
  float grain=texture(atlas,tex).r-.5;
  float facing=clamp(dot(n,eye),0.,1.);
  float rim=(1.-facing)*(1.-facing);
  float rough=f.z+.08*grain;
  vec3 halfLight=normalize(eye+vec3(.35,.8,.25));
  float shine=pow(max(dot(n,halfLight),0.),mix(70.,6.,rough))*(1.-rough);
  float lit=(1.-glow*.84)*smoothstep(.01,.18,max(shade.r,max(shade.g,shade.b)));
  if(f.w> -1.8){
    float flush=-f.w-1.;
    vec3 tint=vec3(1.,1.,1.)+max(0.,flush)*vec3(.19,-.135,-.083)+min(0.,flush)*vec3(.24,.21,.045);
    vec3 scatter=vec3(.112,.039,.019)*(.12+rim+.16*max(0.,-n.y));
    return shade*tint*(1.+.037*grain)+lit*(scatter+vec3(1.,.88,.78)*shine*.105);
  }
  if(f.w> -2.5){
    float band=dot(n,halfLight)-.12*sin(f.x*32.);
    float strand=sin(345.*f.x+13.*sin(13.*f.y+14.*f.x)+.8*sin(191.*f.x));
    float streak=exp(-19.*(band-.62)*(band-.62))*(.84+grain*.55+.11*strand);
    return shade*(1.+.13*grain+.08*streak+.023*strand)+lit*vec3(1.,.90,.8)*(.083*streak+.047*rim+.05*shine);
  }
  if(f.w> -3.5) return shade*(1.+.045*grain)+lit*(.04*rim+.03*shine);
  if(f.w< -4.5) return shade*vec3(.99,.75,.84)+lit*vec3(.042,.012,.02)+.07*shine;
  return shade+lit*vec3(.07,.058,.052)*shine;
}
`;
