import type { BodyTraffic } from "./body-parts.ts";
import { DataTexture, NearestFilter, RGBAIntegerFormat, ShortType, type IUniform, type Object3D, type RawShaderMaterial, type WebGLRenderer } from "three";
import { loadResidentBody } from "./library/index.ts";
import { clothes, Spectacles } from "./flat-apparel.ts";
import { poseResident, tuckedIn } from "./flat-rig.ts";
import type { TrafficItem } from "./scene-input.ts";
import { smooth } from "../../core/index.ts";
import type { BedMotion, OpenFlat, PersonCharacterDraw } from "../layout/index.ts";

interface Build { file: string; tall: boolean; day: number; night: number }
// Bind to the assigned character, never a person's display name or their order on the floor.
const wardrobe = new Map<string, Build>([
  ["almagro/mara", { file: "jumper-white", tall: false, day: 0x427aa4, night: 0x857186 }],
  ["almagro/julian", { file: "jumper-beige", tall: true, day: 0x8d8174, night: 0x968577 }],
]);
const still = { a: 0, b: 0, mix: 0, hand: undefined, back: undefined };
const natural = 0x808080;

class Resident {
  private readonly data = new Int16Array(67 * 8);
  private readonly motion = new DataTexture(this.data, 134, 1, RGBAIntegerFormat, ShortType);
  private body: Awaited<ReturnType<typeof loadResidentBody>>;
  private gone = false;
  private readonly foam = { value: 0 };
  private readonly eyelids = { value: 0 };
  private readonly sleeping = { value: 0 };
  private readonly glasses = new Spectacles();
  private size = 0;
  private wearing: TrafficItem | undefined;
  readonly build: Build;

  constructor(build: Build, uniforms: Record<string, IUniform>, renderer: WebGLRenderer) {
    this.build = build;
    this.motion.minFilter = this.motion.magFilter = NearestFilter;
    this.motion.internalFormat = "RGBA16I";
    const own = { ...uniforms, motionMap: { value: this.motion }, strandPixel: { value: .001 } };
    void loadResidentBody(build.file, own, renderer).then(body => {
      if (this.gone) body?.dispose();
      else if (body) {
        clothes(body.rows.mesh, this.sleeping, build.tall, this.foam, this.eyelids);
        this.body = body;
      }
    }, () => { /* Keep the assigned character when a page cannot load its close body. */ });
  }

  show(item: TrafficItem, draw: PersonCharacterDraw, sleeping: boolean, seconds: number): Object3D | undefined {
    if (!this.body?.ready()) return;
    const { at, turn, scale } = item;
    this.wearing = !this.build.tall && !sleeping ? item : undefined;
    this.sleeping.value = Number(sleeping);
    this.eyelids.value = Number(draw.blink);
    const wash = seconds % 18;
    this.foam.value = draw.targets?.palms ? smooth(3, 4, wash) - smooth(8.7, 10, wash) : 0;
    this.size = scale * poseResident(this.data, draw, this.build.tall);
    this.motion.needsUpdate = true;
    const { rows } = this.body;
    rows.begin();
    rows.add({ id: draw.id, act: "stand", room: 1, stride: 0, x: at[0]!, y: at[1]!, z: at[2]!,
      ahead: turn[0]!, across: turn[1]!, unit: this.size },
    { inks: [natural, natural, sleeping ? this.build.night : this.build.day, sleeping ? 0x7d7575 : natural] }, 1, still, still, 0, 0, 0);
    rows.send();
    return rows.mesh;
  }

  accessories(list: Object3D[], material: RawShaderMaterial): void {
    if (this.wearing) this.glasses.show(list, material, this.wearing, this.data, this.size);
  }

  dispose(): void { this.glasses.dispose(); this.gone = true; this.motion.dispose(); this.body?.dispose(); }
}

export class FlatPeople {
  private readonly worn = new Map<string, Resident>();
  private readonly requested = new Map<string, Build>();
  private readonly shown = new Map<string, Object3D>();

  update(items: readonly TrafficItem[], sleeping: ReadonlyMap<string, BedMotion>, seconds: number, flat: OpenFlat): readonly TrafficItem[] {
    this.requested.clear(); this.shown.clear();
    return items.filter(item => {
      const draw = item.character;
      if (!((item.roomLight ?? 0) & 4)) return true;
      // Props share the fallback skin and its grip, not the resident's joints.
      if (!draw) return !this.shown.has((item as BodyTraffic).id ?? "");
      if (this.shown.has(draw.id)) return false;
      const build = wardrobe.get(draw.character);
      if (!build) return true;
      this.requested.set(draw.id, build);
      const sleep = sleeping.get(draw.id);
      // A person occupies their own lane, without the inward offset of the smaller fallback.
      const shift = sleep?.cover.offset ? .125 * item.scale * sleep.side * (1 - smooth(.43, .69, sleep.exit)) : 0;
      const bed = flat.beds[0]!.plan.keeper;
      if (draw.surfaces) draw.surfaces.floor = (bed.at[1] - bed.cover.height - item.at[1]!) / item.scale;
      const body = this.worn.get(draw.id)?.show(shift ? { ...item, at: [item.at[0]! - shift * item.turn[1]!,
        item.at[1]!, item.at[2]! + shift * item.turn[0]!] } : item, sleep ? tuckedIn(draw, sleep) : draw, !!sleep || !!flat.pyjamas?.has(draw.id), seconds);
      if (!body) return true;
      this.shown.set(draw.id, body);
      return false;
    });
  }

  emit(list: Object3D[], material: RawShaderMaterial, renderer: WebGLRenderer): void {
    for (const [id, build] of this.requested) if (!this.worn.has(id)) this.worn.set(id, new Resident(build, material.uniforms, renderer));
    list.push(...this.shown.values());
    for (const id of this.shown.keys()) this.worn.get(id)!.accessories(list, material);
  }

  dispose(): void {
    for (const person of this.worn.values()) person.dispose();
    this.worn.clear(); this.requested.clear(); this.shown.clear();
  }
}
