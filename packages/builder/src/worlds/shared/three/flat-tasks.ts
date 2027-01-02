import type { PropFrame } from "./flat-fingers.ts";
import { restingCup, sip } from "./flat-sip.ts";
import { biteCentre, biteHeight, portionAt, portions, vegetable, type Serving } from "./flat-bites.ts";
import { seatedWork } from "./flat-meal.ts";
import { diningFork, diningSeat, sampleChair, sampleDiningPhone } from "./flat-dining.ts";
import { nightMatrices } from "./sleep-skin.ts";
import type { SleeperMotion } from "./sleep-poses.ts";
import { Vector3, type Mesh, type Object3D, type RawShaderMaterial } from "three";
import { linenFrame, sleeperMatrices, type OpenFlat, type PlacedFixture } from "../layout/index.ts";
import type { BodyTraffic } from "./body-parts.ts";
import { mattressTop, roomMetre, tableSetting } from "./flat-furniture.ts";
import { atCounter, cooking, taskAt, washing } from "./flat-hands.ts";
import { handsSight, propSight, screenSight, workSight } from "./flat-life.ts";
import { isFlatResident, tallResident } from "./flat-people.ts";
import { phoneFrame } from "./flat-phone.ts";
import { bodyFrame, bookFrame, handAction, HeldProps, placeProp, propFrame, propMatrix } from "./flat-props.ts";
import type { ResidentDraw } from "./flat-rig.ts";
import { loungeOf } from "./flat-sit.ts";
import type { HomeResident } from "./library/split.ts";
import { tendBed } from "./linen-hands.ts";
import { tuckedSleepingRobot } from "./robot-body-sleep.ts";
import { Tools } from "./flat-utensils.ts";
import type { TrafficItem } from "./scene-input.ts";

// Use the nearest setting along the table axis, even when the room rotates.
function placeSide(table: PlacedFixture, item: TrafficItem) {
  return (item.at[0]! - table.at[0]!) * Math.sin(table.heading) -
    (item.at[2]! - table.at[2]!) * Math.cos(table.heading) < 0 ? -1 : 1;
}

export function mealTarget(table: PlacedFixture, item: TrafficItem, unit: number, floor: number, piece = 0) {
  const { width, unit: serving } = tableSetting(table);
  const x = table.at[0]!, z = table.at[2]!, s = Math.sin(table.heading), c = Math.cos(table.heading);
  const offset = vegetable(piece, .066, portions).multiplyScalar(serving);
  const side = placeSide(table, item) * width + offset.x;
  const food = new Vector3(x + side * s + offset.z * c, table.at[1]! + .75 * unit + (biteCentre + biteHeight) * serving, z - side * c + offset.z * s)
    .applyMatrix4(bodyFrame(item, unit, floor).invert());
  food.x = -food.x;
  return food;
}

interface Work { fixture: PlacedFixture; hands: ReturnType<typeof washing>; wearing?: TrafficItem }
export class FlatTasks {
  readonly servings = new Map<number, Serving>();
  readonly parkedBooks = new Map<string, Mesh>();
  private readonly tableProps = new Map<string, HeldProps>();
  private readonly onTable = new Map<string, (material: RawShaderMaterial) => Mesh>();
  readonly tending = new Map<string, TrafficItem>();
  private readonly hanging = washing(0, false).tools;
  private readonly working = new Map<string, Work>();
  private readonly tools = new Map<PlacedFixture, Tools>();

  private place(id: string, prop: "cup" | "phone" | "fork" | "book", frame: PropFrame, item: Pick<TrafficItem, "at" | "turn">, unit: number, floor: number) {
    this.onTable.set(id + "/" + prop, material => {
      let props = this.tableProps.get(id);
      if (!props) this.tableProps.set(id, props = new HeldProps());
      const mesh = props.get(prop, material);
      placeProp(mesh, item, unit, floor, frame);
      if (prop === "book") this.parkedBooks.set(id, mesh);
      return mesh;
    });
  }

  update(flat: OpenFlat, traffic: readonly BodyTraffic[], posed: readonly TrafficItem[], seconds: number,
    roster?: ReadonlyMap<string, HomeResident>, nights?: ReadonlyMap<string, SleeperMotion>): readonly TrafficItem[] {
    this.servings.clear();
    if (flat.meals) for (const side of [-1, 1]) this.servings.set(side, { removed: flat.meals.size ? 0 : portions });
    this.onTable.clear();
    this.parkedBooks.clear();
    this.working.clear();
    this.tending.clear();
    const peopled = !!(flat.lockdown || flat.residents);
    if (flat.lockdown) for (const item of traffic) {
      const body = item.body, name = taskAt(body?.rest);
      if (!name || !body?.id) continue;
      const fixture = flat.fixtures.find(f => f.name === name &&
        Math.hypot(f.at[0]! - item.at[0]!, f.at[2]! - item.at[2]!) < f.scale[0]!);
      if (!fixture) continue;
      const hands = name === "cooker-60"
        ? cooking(seconds, tallResident(posed.find(p => p.character?.id === body.id)?.character?.character, roster?.get(body.id)))
        : washing(seconds, name === "sink-60");
      this.working.set(body.id, { fixture, hands });
    }
    const linen = flat.beds.filter(state => ["making", "stripping", "fresh"].includes(state.stage));
    const berths = new Map<string, number>();
    for (const state of flat.beds) for (const b of state.plan.berths) berths.set(b.id, b.scale);
    const sleepers = new Map<string, NonNullable<NonNullable<BodyTraffic["body"]>["bed"]>>();
    for (const t of traffic) if (t.body?.id && t.body.bed) sleepers.set(t.body.id, t.body.bed);
    if (!peopled && !this.working.size && !linen.length && !sleepers.size) return posed;
    const items: TrafficItem[] = [];
    const tucked = new Map<string, Float32Array>();
    for (const item of posed as readonly (TrafficItem & { id?: string })[]) {
      const id = item.character?.id ?? item.id, work = id && this.working.get(id);
      const state = (item.character || item.mesh.skin) && linen.find(b => b.plan.keeper.id === id);
      const sleep = id ? sleepers.get(id) : undefined;
      if (state && id && traffic.some(t => t.body?.id === id && t.body.rest?.act === "linen")) {
        const first = this.tending.get(id) ?? tendBed(item, state, seconds, flat.lockdown ? roomMetre(flat) : undefined);
        this.tending.set(id, first);
        items.push({ ...item, at: first.at, turn: first.turn, pose: first.pose, character: first.character });
      } else if (!work) {
        const resident = !!item.character && (!item.character.character || isFlatResident(item.character.character));
        if (sleep && id && !(peopled && resident)) {
          const skin = item.character ? { rest: item.character.rest, measures: item.character.measures } : item.mesh.skin;
          if (skin) {
            let pose = tucked.get(id);
            if (!pose) {
              pose = sleeperMatrices(skin, sleep, item.scale, seconds, berths.get(id) ?? item.scale, true);
              const night = nights?.get(id)?.night;
              if (night) pose = nightMatrices(skin, night, item.scale, berths.get(id) ?? item.scale, sleep.cover.length / 1.81,
                roomMetre(flat), seconds, pose);
              tucked.set(id, pose);
            }
            items.push({ ...item, pose, ...(item.character && { character: { ...item.character, pose } }) });
            continue;
          }
          if (!item.character && sleep.exit < .2) {
            items.push({ ...item, mesh: tuckedSleepingRobot(item.mesh) });
            continue;
          }
        }
        items.push(item);
      } else if (item.character) {
        const { pose, character, at, turn } = work.wearing ??= atCounter(item, work.fixture, work.hands);
        items.push({ ...item, pose, character, at, turn });
      } else if (!work.wearing) items.push(item);
    }
    const keeper = flat.beds[0]?.plan.keeper;
    if (!peopled || !keeper) return items;
    const unit = roomMetre(flat);
    const floor = keeper.at[1] - keeper.cover.height, screen = screenSight(flat.fixtures), playing = traffic.some(t => t.body?.rest?.act === "game");
    for (const [id, seat] of flat.books ?? []) {
      this.place(id, "book", bookFrame(propFrame("book", 0, mattressTop), seat.side, 0), seat, unit, floor);
    }
    return items.map(item => {
      const draw = item.character;
      if (!((item.roomLight ?? 0) & 4)) return item;
      const id = draw?.id ?? (item as { id?: string }).id;
      const body = id ? traffic.find(t => t.body?.id === id)?.body : undefined;
      if (!draw) {
        if (!flat.lockdown || !body?.bed) return item;
        const lift = (mattressTop * unit - body.bed.cover.height) * (1 - body.bed.exit);
        return { ...item, at: [item.at[0]!, item.at[1]! + lift, item.at[2]!] };
      }
      const rest = body?.rest, action = flat.lockdown ? handAction(rest?.act, rest?.kind) : undefined, work = this.working.get(draw.id);
      const lounge = flat.lockdown && draw.surfaces && rest?.kind === "sofa" ? loungeOf(rest, unit) : undefined;
      const seat = action?.prop === "book" && flat.books?.get(draw.id);
      const sit = body?.sit, clockBook = sit?.reading;
      const reading = sit?.rising || (sit && sit.settled < 1) ? 0
        : clockBook ? Math.min(clockBook.elapsed, clockBook.remaining) : Infinity;
      const prop = seat && reading <= 0 ? undefined : lounge?.away === undefined ? action?.prop : "controller";
      if (seat && prop) this.onTable.delete(draw.id + "/book");
      const hold = prop === "phone" && action?.hold;
      const home = roster?.get(draw.id), tall = tallResident(draw.character, home);
      const size = home?.choice.size ?? (tall ? 1.01 : 1);
      const table = prop === "fork" && flat.fixtures.find(f => f.name === "dining-table");
      const clock = table && flat.meals?.get(draw.id);
      const bite = clock ? portionAt(clock, tall) : undefined;
      const time = table && flat.meals ? bite?.phase ?? 0 : seconds;
      const food = table ? mealTarget(table, item, unit, floor, bite?.piece) : undefined;
      // No food before someone who only sits there.
      const bare = rest?.kind === "table" && rest.act === "sit" && flat.fixtures.find(f => f.name === "dining-table");
      if (bare && flat.meals) this.servings.set(placeSide(bare, item), { removed: portions });
      if (table && bite) this.servings.set(placeSide(table, item), { removed: bite.removed });
      const frame = prop === "book" && seat ? bookFrame(propFrame("book", seconds, mattressTop), seat.side, reading)
        : hold ? phoneFrame(tall, seconds, hold,
        rest?.kind === "stand" ? undefined : .42, lounge) : undefined;
      const sees = !flat.lockdown ? undefined : work ? workSight(work.fixture, work.hands) : rest?.act === "game" || !prop && playing && rest?.kind === "sofa" ? screen
        : prop && hold !== "calling" ? propSight(prop, item, unit, floor, frame ?? propFrame(prop, seconds, prop === "book" ? mattressTop : .42, lounge)) : rest?.act === "linen" ? handsSight(item) : undefined;
      const fitted: ResidentDraw = { ...draw, frame, metre: unit / item.scale, fittedSeat: !!flat.lockdown, ...(flat.lockdown && { prop, sees }), ...(lounge && { lounge }) };
      if (rest?.act === "applaud") fitted.handPose = "open";
      if (rest?.act === "linen") fitted.handPose = "curl";
      if (draw.surfaces) fitted.surfaces = { ...draw.surfaces, floor: (floor - item.at[1]!) / item.scale };
      if (flat.lockdown && (rest?.kind === "table" || rest?.kind === "desk") && !body?.sit) {
        const active = prop === "fork" || prop === "laptop";
        const seat = active ? sampleChair(tall, { settled: 1 })?.sample : diningSeat(tall);
        if (seat && active) fitted.frame = seatedWork(seat, tall, prop, time, food, 1, size);
        if (bite && fitted.frame) fitted.frame.bite = bite.jaw;
        if (table && bite?.carried && fitted.frame) {
          const outer = 1 - Math.min(1, (bite.phase - .92) / 1.65);
          const centre = new Vector3(-.0099 * outer, .0002 * outer, .1055).applyMatrix4(propMatrix(fitted.frame))
            .applyMatrix4(bodyFrame(item, unit, floor));
          centre.y -= biteHeight * tableSetting(table).unit * outer;
          this.servings.set(placeSide(table, item), { removed: bite.removed, centre, scale: bite.scale });
        }
        if (seat) fitted.sample = seat;
      }
      if (flat.lockdown && body?.sit?.dining) {
        const { reading, settled, rising } = body.sit;
        const motion = reading && settled === 1 && !rising
          ? sampleDiningPhone(tall, reading.elapsed, reading.remaining)
          : sampleChair(tall, body.sit, !!reading);
        if (motion) {
          const c = Math.cos(motion.yaw), s = Math.sin(motion.yaw), [x = 0, z = 0] = item.turn;
          fitted.sample = motion.sample;
          delete fitted.prop;
          delete fitted.frame;
          delete fitted.sees;
          const posed = { ...item, turn: [c * x + s * z, c * z - s * x], character: fitted };
          const phone = motion.phone;
          const fork = body.sit.meal ? diningFork(motion.sample, body.sit, tall, time, food, size) : undefined;
          if (phone && motion.sample.wrists?.[1].held?.weight) {
            fitted.prop = "phone";
            fitted.frame = phone;
          } else if (phone || fork) {
            this.place(draw.id, phone ? "phone" : "fork", phone || fork!, phone ? posed : item, unit, floor);
          }
          if (fork && bite?.drink !== undefined) this.place(draw.id, "cup", restingCup(bite.drink > 10), item, unit, floor);
          return posed;
        }
      }
      if (table && bite && !body?.sit && fitted.sample && fitted.frame && bite.drink !== undefined) {
        const t = bite.drink;
        const drinking = t >= 0 && t <= 10;
        const cup = drinking ? sip(fitted.sample, tall, size, t, fitted.frame) : restingCup(t > 10);
        if (drinking) delete fitted.sees;
        this.place(draw.id, "cup", cup, item, unit, floor);
      }
      if (body?.bed) {
        const lift = flat.lockdown ? (mattressTop * unit - body.bed.cover.height) * (1 - body.bed.exit) : 0;
        const resident = !draw.character || isFlatResident(draw.character);
        const ownBed = flat.beds.find(s => s.plan.berths.some(b => b.id === id))?.plan.keeper ?? keeper;
        const bodyScale = id ? roster?.get(id)?.choice.size ?? 1 : 1;
        // Undo the sleeping pose's hip offset in actor units for FlatPeople. Other sleepers
        // share the raised mattress height without shifting along the headboard.
        const up = resident ? (.45 * item.scale - .064 * linenFrame(ownBed).unit - .483 * unit * bodyScale) * (1 - body.bed.exit) : 0;
        return { ...item, at: [item.at[0]! + up * item.turn[0]!, item.at[1]! + lift, item.at[2]! + up * item.turn[1]!], character: fitted };
      }
      return { ...item, character: fitted };
    });
  }
  tableObjects(list: Object3D[], material: RawShaderMaterial): void {
    for (const phone of this.onTable.values()) list.push(phone(material));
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
  dispose(): void {
    for (const props of this.tableProps.values()) props.dispose();
    this.tableProps.clear();
    this.onTable.clear();
    this.parkedBooks.clear();
    for (const tools of this.tools.values()) tools.dispose(); this.tools.clear();
    this.tending.clear(); this.working.clear(); }
}
