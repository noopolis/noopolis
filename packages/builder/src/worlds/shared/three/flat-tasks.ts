import type { Mesh, Object3D, RawShaderMaterial } from "three";
import { linenFrame, type OpenFlat, type PlacedFixture } from "../layout/index.ts";
import type { BodyTraffic } from "./body-parts.ts";
import { mattressTop, roomMetre } from "./flat-furniture.ts";
import { atCounter, cooking, taskAt, washing } from "./flat-hands.ts";
import { handProp } from "./flat-props.ts";
import type { ResidentDraw } from "./flat-rig.ts";
import { tendBed } from "./linen-hands.ts";
import { Tools } from "./flat-utensils.ts";
import type { TrafficItem } from "./scene-input.ts";

interface Work { fixture: PlacedFixture; hands: ReturnType<typeof washing>; wearing?: TrafficItem }
export class FlatTasks {
  readonly tending = new Map<string, TrafficItem>();
  private readonly hanging = washing(0, false).tools;
  private readonly working = new Map<string, Work>();
  private readonly tools = new Map<PlacedFixture, Tools>();

  update(flat: OpenFlat, traffic: readonly BodyTraffic[], posed: readonly TrafficItem[], seconds: number): readonly TrafficItem[] {
    this.working.clear();
    this.tending.clear();
    if (flat.lockdown) for (const item of traffic) {
      const body = item.body, name = taskAt(body?.rest);
      if (!name || !body?.id) continue;
      const fixture = flat.fixtures.find(f => f.name === name &&
        Math.hypot(f.at[0]! - item.at[0]!, f.at[2]! - item.at[2]!) < f.scale[0]!);
      if (!fixture) continue;
      const hands = name === "cooker-60" ? cooking(seconds) : washing(seconds, name === "sink-60");
      this.working.set(body.id, { fixture, hands });
    }
    const linen = flat.beds.filter(state => ["making", "stripping", "fresh"].includes(state.stage));
    if (!flat.lockdown && !this.working.size && !linen.length) return posed;
    const items: TrafficItem[] = [];
    for (const item of posed as readonly (TrafficItem & { id?: string })[]) {
      const id = item.character?.id ?? item.id, work = id && this.working.get(id);
      const state = (item.character || item.mesh.skin) && linen.find(b => b.plan.keeper.id === id);
      if (state && id && traffic.some(t => t.body?.id === id && t.body.rest?.act === "linen")) {
        const first = this.tending.get(id) ?? tendBed(item, state, seconds, flat.lockdown ? roomMetre(flat) : undefined);
        this.tending.set(id, first);
        items.push({ ...item, at: first.at, turn: first.turn, pose: first.pose, character: first.character });
      } else if (!work) items.push(item);
      else if (item.character) {
        const { pose, character, at, turn } = work.wearing ??= atCounter(item, work.fixture, work.hands);
        items.push({ ...item, pose, character, at, turn });
      } else if (!work.wearing) items.push(item);
    }
    const keeper = flat.beds[0]?.plan.keeper;
    if (!flat.lockdown || !keeper) return items;
    const unit = roomMetre(flat);
    const floor = keeper.at[1] - keeper.cover.height;
    return items.map(item => {
      const draw = item.character;
      if (!draw || !((item.roomLight ?? 0) & 4)) return item;
      const body = traffic.find(t => t.body?.id === draw.id)?.body;
      const fitted: ResidentDraw = { ...draw, metre: unit / item.scale, prop: handProp(body?.rest) };
      if (draw.surfaces) fitted.surfaces = { ...draw.surfaces, floor: (floor - item.at[1]!) / item.scale };
      if (body?.bed) {
        const lift = (mattressTop * unit - keeper.cover.height) * (1 - body.bed.exit);
        // Undo the sleeping pose's hip offset in actor units. The headboard belongs to
        // the bed, but the distance from the hip to the resting head belongs to the body.
        const up = (.45 * item.scale - .064 * linenFrame(keeper).unit - .483 * unit) * (1 - body.bed.exit);
        return { ...item, at: [item.at[0]! + up * item.turn[0]!, item.at[1]! + lift, item.at[2]! + up * item.turn[1]!], character: fitted };
      }
      return { ...item, character: fitted };
    });
  }
  using(f: PlacedFixture): boolean {
    for (const work of this.working.values()) if (work.fixture === f && work.wearing) return true;
    return false;
  }
  emit(list: Object3D[], material: RawShaderMaterial, basin?: PlacedFixture): void {
    if (basin && !this.using(basin)) {
      let tools = this.tools.get(basin);
      if (!tools) this.tools.set(basin, tools = new Tools(material));
      tools.show(list, basin, this.hanging);
    }
    for (const { fixture, hands, wearing } of this.working.values()) {
      if (!wearing) continue;
      let tools = this.tools.get(fixture);
      if (!tools) this.tools.set(fixture, tools = new Tools(material));
      tools.show(list, fixture, hands.tools);
    }
  }
  warm(fixtures: readonly PlacedFixture[], material: RawShaderMaterial): Mesh | undefined {
    const stove = fixtures.find(f => f.name === "cooker-60");
    if (!stove) return;
    let tools = this.tools.get(stove);
    if (!tools) this.tools.set(stove, tools = new Tools(material));
    const list: Object3D[] = [];
    tools.show(list, stove, [{ name: "board", at: [-.585, .003, .168] }]);
    return list[0] as Mesh | undefined;
  }
  dispose(): void { for (const tools of this.tools.values()) tools.dispose(); this.tools.clear();
    this.tending.clear(); this.working.clear(); }
}
