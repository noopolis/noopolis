import { DataTexture, NearestFilter, RGBAIntegerFormat, ShortType, type IUniform, type Object3D, type WebGLRenderer } from "three";
import { loadResidentBody } from "./library/index.ts";
import { poseResident } from "./flat-rig.ts";
import type { TrafficItem } from "./scene-input.ts";
import { smooth } from "../../core/index.ts";
import type { BedMotion, PersonCharacterDraw } from "../layout/index.ts";

interface Build { file: string; tall: boolean; night: number }
// Bind to the assigned character, never a person's display name or their order on the floor.
const wardrobe = new Map<string, Build>([
  ["almagro/mara", { file: "jumper-white", tall: false, night: 0x74667c }],
  ["almagro/julian", { file: "jumper-beige", tall: true, night: 0x897864 }],
]);
const still = { a: 0, b: 0, mix: 0, hand: undefined, back: undefined };
const natural = 0x808080;

class Resident {
  private readonly data = new Int16Array(67 * 8);
  private readonly motion = new DataTexture(this.data, 134, 1, RGBAIntegerFormat, ShortType);
  private body: Awaited<ReturnType<typeof loadResidentBody>>;
  private gone = false;
  readonly build: Build;

  constructor(build: Build, uniforms: Record<string, IUniform>, renderer: WebGLRenderer) {
    this.build = build;
    this.motion.minFilter = this.motion.magFilter = NearestFilter;
    this.motion.internalFormat = "RGBA16I";
    const own = { ...uniforms, motionMap: { value: this.motion }, strandPixel: { value: .001 } };
    void loadResidentBody(build.file, own, renderer).then(body => {
      if (this.gone) body?.dispose();
      else this.body = body;
    }, () => { /* Keep the assigned character when a page cannot load its close body. */ });
  }

  show({ at, scale, turn }: TrafficItem, draw: PersonCharacterDraw, sleeping: boolean): Object3D | undefined {
    if (!this.body?.ready()) return;
    const size = poseResident(this.data, draw, this.build.tall);
    this.motion.needsUpdate = true;
    const { rows } = this.body;
    rows.begin();
    rows.add({ id: draw.id, act: "stand", room: 1, stride: 0, x: at[0]!, y: at[1]!, z: at[2]!,
      ahead: turn[0]!, across: turn[1]!, unit: scale * size },
    { inks: [natural, natural, sleeping ? this.build.night : natural, sleeping ? 0x7d7575 : natural] }, 1, still, still, 0, 0, 0);
    rows.send();
    return rows.mesh;
  }

  dispose(): void { this.gone = true; this.motion.dispose(); this.body?.dispose(); }
}

export class FlatPeople {
  private readonly worn = new Map<string, Resident>();
  private readonly requested = new Map<string, Build>();
  private readonly shown = new Map<string, Object3D>();

  update(items: readonly TrafficItem[], sleeping: ReadonlyMap<string, BedMotion>): readonly TrafficItem[] {
    this.requested.clear(); this.shown.clear();
    return items.filter(item => {
      const draw = item.character;
      if (!draw || !((item.roomLight ?? 0) & 4)) return true;
      if (this.shown.has(draw.id)) return false;
      const build = wardrobe.get(draw.character);
      if (!build) return true;
      this.requested.set(draw.id, build);
      const sleep = sleeping.get(draw.id);
      // A person occupies their own lane, without the inward offset of the smaller fallback.
      const shift = sleep?.cover.offset ? .125 * item.scale * sleep.side * (1 - smooth(.43, .69, sleep.exit)) : 0;
      const body = this.worn.get(draw.id)?.show(shift ? { ...item, at: [item.at[0]! - shift * item.turn[1]!,
        item.at[1]!, item.at[2]! + shift * item.turn[0]!] } : item, draw, !!sleep);
      if (!body) return true;
      this.shown.set(draw.id, body);
      return false;
    });
  }

  emit(list: Object3D[], uniforms: Record<string, IUniform>, renderer: WebGLRenderer): void {
    for (const [id, build] of this.requested) if (!this.worn.has(id)) this.worn.set(id, new Resident(build, uniforms, renderer));
    list.push(...this.shown.values());
  }

  dispose(): void {
    for (const person of this.worn.values()) person.dispose();
    this.worn.clear(); this.requested.clear(); this.shown.clear();
  }
}
