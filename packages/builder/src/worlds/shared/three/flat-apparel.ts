import { Matrix4, Quaternion, RawShaderMaterial, Vector3, type Mesh, type Object3D } from "three";
import { Pieces } from "./flat-utensils.ts";
import type { TrafficItem } from "./scene-input.ts";

// This body belongs to a resident. Only its two private materials receive the indoor wardrobe.
// Dress the legs down to the ankles and soften the shoes to socks while the resident is in bed.
export function clothes(mesh: Mesh, sleeping: { value: number }, tall: boolean): void {
  for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
    if (!(material instanceof RawShaderMaterial)) continue;
    material.uniforms["inBed"] = sleeping;
    material.vertexShader = material.vertexShader.replace("void main(){", "out vec4 garment; uniform float inBed;\nvoid main(){")
      .replace("ivec4 j=bones();", `ivec4 j=bones();
        garment=vec4(p,j.x>=59 || (j.x==0 && p.y<${tall ? ".94" : ".87"}) ? 1. : 0.);
        if(inBed>.5 && (j.x==61 || j.x==64)) p.z*=.84;`);
    material.fragmentShader = material.fragmentShader.replace("void main(){", "in vec4 garment; uniform float inBed;\nvoid main(){")
      .replace("  fragColor=vec4(cityLight", `  vec3 local=garment.xyz;
  if(garment.w>.5 && vKind==0){
    float knit=.92+.08*cos(local.y*720.);
    if(inBed>.5){
      float stripe=sin(local.x*410.)*sin(local.z*380.);
      vec3 cotton=${tall ? "vec3(.113,.148,.22)" : "vec3(.29,.215,.287)"};
      c=mix(cotton*(1.+stripe*.085),vec3(.35,.34,.31)*knit,1.-smoothstep(.119,.125,local.y));
    }else if(local.y>.126){
      vec3 thread=${tall ? "vec3(.045,.058,.094)" : "vec3(.135,.124,.116)"};
      c=mix(thread*(.7+dot(c,vec3(.36))*.65),c,.18);
    }
  }
  ${tall ? `if(vKind==0 && skin>.3 && local.z>.03 && local.y>1.515 && local.y<1.6){
    float jaw=1.-smoothstep(1.553,1.565+abs(local.x)*.59,local.y);
    float lip=1.-smoothstep(.006,.011,abs(local.y-1.566));
    float stubble=fract(sin(dot(floor(local.xy*760.),vec2(23.9,71.3)))*4573.);
    c*=1.-jaw*(.51+stubble*.27)*(1.-lip*(1.-smoothstep(.017,.029,abs(local.x))));
  }` : ""}
  fragColor=vec4(cityLight`);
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
    this.turn.fromArray(data, head).normalize();
    this.shift.fromArray(data, head + 4).multiplyScalar(4 / 32767);
    const c = item.turn[1]! * size, s = item.turn[0]! * size;
    frame.matrixWorld.set(c, 0, s, item.at[0]!, 0, size, 0, item.at[1]!, -s, 0, c, item.at[2]!, 0, 0, 0, 1);
    frame.matrixWorld.multiply(this.matrix.compose(this.shift, this.turn, this.scale));
    list.push(frame);
  }
  dispose(): void { this.frame?.geometry.dispose(); }
}
