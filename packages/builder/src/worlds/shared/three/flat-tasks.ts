import type { Object3D, RawShaderMaterial } from "three";
import type { OpenFlat, PlacedFixture } from "../layout/index.ts";
import type { BodyTraffic } from "./body-parts.ts";
import { atCounter, cooking, taskAt, washing } from "./flat-hands.ts";
import { tendBed } from "./linen-hands.ts";
import { Tools } from "./flat-utensils.ts";
import type { TrafficItem } from "./scene-input.ts";

interface Work { fixture: PlacedFixture; hands: ReturnType<typeof washing>; wearing?: TrafficItem }
export class FlatTasks {
  private readonly working = new Map<string, Work>();
  private readonly tools = new Map<PlacedFixture, Tools>();

  update(flat: OpenFlat, traffic: readonly BodyTraffic[], posed: readonly TrafficItem[], seconds: number): readonly TrafficItem[] {
    this.working.clear();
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
    if (!this.working.size && !linen.length) return posed;
    const tending = new Map<string, TrafficItem>();
    const items: TrafficItem[] = [];
    for (const item of posed as readonly (TrafficItem & { id?: string })[]) {
      const id = item.character?.id ?? item.id, work = id && this.working.get(id);
      const state = item.character && linen.find(b => b.plan.keeper.id === id);
      if (state && id && traffic.some(t => t.body?.id === id && t.body.rest?.act === "linen")) {
        const first = tending.get(id) ?? tendBed(item, state, seconds);
        tending.set(id, first);
        items.push({ ...item, turn: first.turn, pose: first.pose, character: first.character });
      } else if (!work) items.push(item);
      else if (item.character) {
        const { pose, character, at, turn } = work.wearing ??= atCounter(item, work.fixture, work.hands);
        items.push({ ...item, pose, character, at, turn });
      } else if (!work.wearing) items.push(item);
    }
    return items;
  }
  using(f: PlacedFixture): boolean {
    for (const work of this.working.values()) if (work.fixture === f && work.wearing) return true;
    return false;
  }
  emit(list: Object3D[], material: RawShaderMaterial): void {
    for (const { fixture, hands, wearing } of this.working.values()) {
      if (!wearing) continue;
      let tools = this.tools.get(fixture);
      if (!tools) this.tools.set(fixture, tools = new Tools(material));
      tools.show(list, fixture, hands.tools);
    }
  }
  dispose(): void { for (const tools of this.tools.values()) tools.dispose(); this.tools.clear(); this.working.clear(); }
}
