// Things of a few parts that move and are looked at from near, as boats with their oars: whoever knows them says each frame
// what stands where, in which of its sizes and in which colour. Each part in each size is one draw.
import { BufferAttribute, FrontSide, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NoBlending, RawShaderMaterial } from "three";
import { boatFragment, boatShadowVertex, boatVertex } from "./carved-boat-shader.ts";
import type { StoneArrays } from "./carved-stone-mesh.ts";
import type { OwnDraw, OwnStage } from "./carved-stone.ts";
import { makeDepthMaterial } from "./sun-shadow-pass.ts";

export interface PartPlace {
  readonly part: number; readonly level: number;
  /** Three rows of four that turn, scale and move it into the world; its colour (0 to 1) and seed; whether it throws a shadow. */
  readonly rows: ArrayLike<number>; readonly tone: readonly [number, number, number, number]; readonly shade: boolean;
}

const FLOATS = 16, NAMES = ["partX", "partY", "partZ", "partTone"] as const;
interface Batch { readonly mesh: Mesh; readonly data: InstancedBufferAttribute[]; count: number }
function batchOf(a: StoneArrays, room: number, material: RawShaderMaterial): Batch {
  const g = new InstancedBufferGeometry(), data = NAMES.map((name) => { const d = new InstancedBufferAttribute(new Float32Array(room * 4), 4); g.setAttribute(name, d); return d; });
  g.setAttribute("position", new BufferAttribute(a.position, 3));
  g.setAttribute("normal", new BufferAttribute(a.normal, 4, true));
  g.setAttribute("look", new BufferAttribute(a.look, 4, true));
  g.setIndex(new BufferAttribute(a.index, 1));
  const mesh = new Mesh(g, material);
  mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
  return { mesh, data, count: 0 };
}
function add(batch: Batch, { rows, tone }: PartPlace): void {
  if ((batch.count + 1) * 4 > batch.data[0]!.array.length) return;
  for (let k = 0; k < FLOATS; k++) batch.data[k >> 2]!.array[batch.count * 4 + (k & 3)] = k < 12 ? rows[k]! : tone[k - 12]!;
  batch.count++;
}
function send(batch: Batch): void { (batch.mesh.geometry as InstancedBufferGeometry).instanceCount = batch.count; for (const d of batch.data) d.needsUpdate = true; }

export class MovingParts implements OwnDraw {
  private readonly material = new RawShaderMaterial({ name: "MovingParts", vertexShader: boatVertex, fragmentShader: boatFragment, glslVersion: GLSL3, side: FrontSide, blending: NoBlending, uniforms: { waterLine: { value: 0 } } });
  private readonly batches: readonly (readonly Batch[])[]; private readonly shades: readonly Batch[];
  private shade: RawShaderMaterial | undefined; private built = false; private asked = false;

  /** Each part from its finest size on, and how many of it there can be. */
  constructor(parts: readonly { readonly levels: readonly StoneArrays[]; readonly room: number }[]) {
    this.batches = parts.map(({ levels, room }) => levels.map((a) => batchOf(a, room, this.material)));
    this.shades = parts.map(({ levels, room }) => batchOf(levels.at(-1)!, room, this.material));
  }

  /** Whether the program is linked, so that it can take the place of a plainer drawing. */
  get ready(): boolean { return this.built; }

  /** What there is from now on, and the height of the water in the world. */
  place(list: readonly PartPlace[], water: number): void {
    this.material.uniforms["waterLine"]!.value = water;
    for (const batch of [...this.batches.flat(), ...this.shades]) batch.count = 0;
    for (const p of list) { add(this.batches[p.part]![p.level]!, p); if (p.shade) add(this.shades[p.part]!, p); }
    for (const batch of [...this.batches.flat(), ...this.shades]) if (batch.count) send(batch);
  }

  emit({ list, casters, city, renderer, camera }: OwnStage): void {
    if (!this.asked) {
      this.asked = true;
      const uniforms = city();
      Object.assign(this.material.uniforms, uniforms);
      this.shade = makeDepthMaterial(boatShadowVertex, { sunLightMatrix: uniforms["sunLightMatrix"]! });
      void renderer.compileAsync(new Mesh(this.batches[0]![0]!.mesh.geometry, this.material), camera).then(() => { this.built = true; }, () => { this.built = true; });
    }
    if (!this.built) return;
    const night = !!this.material.uniforms["lampField"]?.value;
    if (!!this.material.defines["NIGHT_LAMPS"] !== night) { if (night) this.material.defines["NIGHT_LAMPS"] = 1; else delete this.material.defines["NIGHT_LAMPS"]; this.material.needsUpdate = true; }
    for (const levels of this.batches) for (const { mesh, count } of levels) if (count) list.push(mesh);
    for (const { mesh, count } of this.shades) if (count) casters.push({ geometry: mesh.geometry, instanced: true, material: this.shade! });
  }

  dispose(): void {
    for (const { mesh } of [...this.batches.flat(), ...this.shades]) mesh.geometry.dispose();
    this.material.dispose(); this.shade?.dispose();
    this.shade = undefined; this.built = this.asked = false;
  }
}
