// To order and pay at a counter: a café, a pharmacy desk, a ticket desk. Customer and staff each follow what they see, heard, hold and want.
import { CREDIT_CARD, DEBIT_CARD, findItem, packageLabel, type ItemSpec } from "@noopolis/model";
import { checkpoint } from "./personal-checkpoint.ts";
import { soldItem } from "./society-use-money.ts";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import type { Option, OrderFacts } from "./personal-types.ts";
import type { World, WorldPlace } from "./society-world.ts";

type Why = readonly [fact: string, points: number];
interface Pay { thing: string; action: string; from: "cash" | "debit" | "credit" }
/** One row of the price list. `self` hands the thing over in the payment, without staff. */
export interface Sale { item: ItemSpec; price: number; at?: string; self: boolean; pays: Pay[] }
export interface Counter { spot?: string; sales: Sale[]; makes: { thing: string; action: string; at?: string; item: string }[] }

/** What a place sells over a counter, read from its priced things. Undefined where nobody can pay, and in a shop with shelves. */
export function counterOf(world: World, place: WorldPlace | undefined): Counter | undefined {
  if (!place || world.shopFloor(place)) return undefined;
  const sales = new Map<string, Sale>();
  for (const thing of place.setup.things) for (const action of thing.actions) {
    const move = action.moves, item = move?.to === "place" && action.who === "anyone" ? soldItem(place, action) : undefined;
    if (!item || !move || typeof move.sum !== "number" || (move.from !== "cash" && move.from !== "debit" && move.from !== "credit")) continue;
    const self = !!action.gives, key = item.label + (self ? "/self" : ""), sale = sales.get(key) ?? { item, price: move.sum, ...(thing.at && { at: thing.at }), self, pays: [] };
    sale.pays.push({ thing: thing.label, action: action.name, from: move.from });
    sales.set(key, sale);
  }
  if (!sales.size) return undefined;
  const spot = [...sales.values()].find(s => !s.self && s.at)?.at;
  return { ...(spot && { spot }), sales: [...sales.values()],
    makes: place.setup.things.flatMap(t => t.actions.flatMap(a => a.who === "staff" && a.gives ? [{ thing: t.label, action: a.name, ...(t.at && { at: t.at }), item: a.gives.label }] : [])) };
}

const plain = (text: string) => text.toLocaleLowerCase("en").normalize("NFC").replace(/[.!?]+$/, "").trim();
/** An order names the thing and nothing else. */
export const orderLine = (item: string) => item[0]!.toUpperCase() + item.slice(1) + ", please.";
export const orderedItem = (text: string, counter: Counter) => counter.sales.find(s => !s.self && plain(text) === plain(orderLine(s.item.label)));
const content = (text: string) => plain(text).split(/[^\p{L}\d]+/u).filter(w => w.length > 2 && !/^(?:the|and|for|with|box|bag|pack)$/.test(w)).map(w => w.replace(/s$/, ""));
/** The own goal that names this thing, if any. "No coffee" does not. */
export function onMyList(goal: string | undefined, item: string) {
  const want = content(item);
  return !want.length ? undefined : (goal ?? "").split(/[,;:.!\n]/).find(clause => !/\b(?:avoid|no|never|not|don't|without)\b/i.test(clause) && /\b(?:buy|get|fetch|pick|collect|bring|need|order)\b/i.test(clause)
    && (words => want.every(w => words.has(w)))(new Set(content(clause))));
}

interface Order { place: string; item: string; use?: string; price: number; fact: string; self: boolean; since: number; said?: number; paid?: number; got?: number; used?: boolean; lost?: boolean }
/** What a customer asked me for, and what I did about it. */
interface Task { who: string; item: string; place: string; at: number; paid?: number; made?: number }
export interface CounterInput {
  world: World; view: WorldView; menu: ReturnType<World["targets"]>; legal: Option[]; add: (o: Option) => void;
  hunger: number; thirst: number; full: boolean; due: { goal: string; seconds: number } | undefined; departing: boolean;
  /** What I heard ordered and saw paid, from the words at the counter. */
  heard: readonly { who: string; item: string; at: number; paid?: number }[];
}
/** Longest wait at a counter before I give up: nobody comes, or somebody else takes long. */
const PATIENCE = 240, SERVED = 900, LATER = 5400;
/** A choice at a counter stands above what one does on the side. */
const STRONG = 14;

export function counter(spec: AgentMindSpec, habit: string, draw: (key: string) => number) {
  const { id } = spec, closed = new Map<string, number>(), bought = new Set<string>(), declined = new Set<string>(), gifts = new Set<string>();
  let order: Order | undefined, tasks: Task[] = [], here: string | undefined, came = 0, queueing: number | undefined, alone: number | undefined, open = false, again = Infinity;

  const method = (world: World, sale: Sale) => {
    const me = world.of(id), account = world.accounts.get(id), cash = findItem(me.items, "cash")?.count ?? 0;
    const can = (p: Pay) => !declined.has(p.thing + "/" + p.action) && !!account && (p.from === "cash" ? cash >= sale.price : p.from === "debit" ? !!findItem(me.items, DEBIT_CARD) && account.balance >= sale.price
      : !!findItem(me.items, CREDIT_CARD) && account.owed + sale.price <= account.limit);
    return (["cash", "debit", "credit"] as const).flatMap(from => sale.pays.filter(p => p.from === from && can(p)))[0];
  };
  /** What on this price list serves me now, from my own body, goal, taste and day. */
  function wish(world: World, at: Counter, place: string, hunger: number, thirst: number, full: boolean): { sale: Sale; why: Why } | undefined {
    const planned = !!spec.day?.some(l => l.to === place), cups = /\b(?:coffee|espresso|latte|cappuccino|cortado|flat white|americano)\b/i;
    const rows = at.sales.filter(s => method(world, s)).flatMap(sale => {
      const { label, use } = sale.item, taste = draw("counter/" + label), usual = use === "drink" && (label.toLowerCase().includes(habit) || habit === "coffee" && cups.test(label));
      if (onMyList(spec.goal, label) && !bought.has(label)) return [{ sale, why: ["I need " + label, 8 + taste] as Why }];
      if (use === "drink" && (thirst > .4 || planned && !bought.has(place + "/drink"))) return [{ sale, why: [thirst > .4 ? "I am thirsty" : "I came here for a drink", 2 + 5 * thirst + taste + (usual ? 1.5 : 0)] as Why }];
      if (use === "eat" && !full && hunger > .45) return [{ sale, why: ["I am hungry", 1 + 7 * hunger + taste] as Why }];
      return [];
    });
    return rows.sort((a, b) => b.why[1] - a.why[1] || (a.sale.item.label < b.sale.item.label ? -1 : 1))[0];
  }
  const shut = (place: string, now: number) => now - (closed.get(place) ?? -Infinity) < LATER;
  const go = (i: CounterInput, to: string, goal: string, why: readonly Why[]) => { if (i.menu.fields["go.to"]?.includes(to)) i.add({ verb: "go", params: { to }, goal, drive: "duty", finish: true, why }); };
  const stand = (i: CounterInput, goal: string, why: Why, sec = 8) => i.add({ verb: "wait", params: { for: goal }, goal, drive: "duty", finish: true, requiresSec: sec, why: [why] });
  const use = (i: CounterInput, thing: string, action: string, goal: string, why: Why) => {
    const task = i.world.activeTasks.get(id)?.taskId;
    if (i.menu.dependent?.["use.action"]?.options[thing]?.includes(action)) i.add({ verb: "use", params: { thing, action }, goal, drive: "duty", finish: true, why: [why], ...(task && { pauseTask: task }) });
  };

  /** I work here. Who stands at the counter is served, and what is paid is made. */
  function serve(i: CounterInput, at: Counter, place: WorldPlace, now: number) {
    const { world } = i, spot = world.of(id).spot;
    for (const h of i.heard) {
      const known = tasks.find(t => t.who === h.who && t.at === h.at);
      if (!known) tasks.push({ ...h, place: place.id });
      else if (h.paid !== undefined) known.paid ??= h.paid;
    }
    tasks = tasks.filter(t => now - t.at < 3600);
    const next = tasks.find(t => t.place === place.id && t.paid !== undefined && t.made === undefined), make = next && at.makes.find(m => m.item === next.item);
    open = !!next;
    if (next && make) {
      if (make.at && make.at !== spot) go(i, make.at, "serve", [["they paid for the " + next.item, STRONG]]);
      else use(i, make.thing, make.action, "make order", ["they paid for the " + next.item, STRONG]);
    }
    if (!at.spot || spot === at.spot || i.departing) return;
    const customer = [...world.handles.keys()].some(who => who !== id && !world.isStaff(who, place) && world.inSight(id, who) && world.of(who).spot === at.spot);
    open ||= customer;
    go(i, at.spot, customer ? "serve" : "my counter", [customer ? ["somebody stands at the counter", STRONG] : ["my place is at the counter", 3]]);
  }

  /** I am a customer here. */
  function buy(i: CounterInput, at: Counter, place: WorldPlace, now: number) {
    const { world, legal } = i, me = world.of(id), name = (who: string) => world.nameOf(who).split(" ")[0]!;
    const seen = [...world.handles.keys()].filter(who => who !== id && world.inSight(id, who)), staff = seen.filter(who => world.isStaff(who, place) && !world.sleeping(who));
    if (order?.place !== place.id) order = undefined;
    if (order && order.got === undefined) {
      const mine = order, sale = at.sales.find(s => s.item.label === mine.item && s.self === mine.self), got = me.items.find(x => x.label === mine.item);
      if (mine.paid !== undefined) {
        open = true;
        if (i.menu.fields["take.item"]?.includes(mine.item)) i.add({ verb: "take", params: { item: mine.item }, goal: "collect", drive: "duty", finish: true, why: [["my " + mine.item + " is ready", STRONG]] });
        else if (now - mine.paid < SERVED) { stand(i, "my order", ["my " + mine.item + " is not ready yet", STRONG - 2]); hold(legal, mine.item); }
        else { mine.lost = true; mine.got = now; closed.set(place.id, now); }
        return;
      }
      const pay = sale && method(world, sale);
      if (!sale || !pay || now - mine.since > PATIENCE || got && mine.self) order = undefined;
      else if (mine.said !== undefined || mine.self) {
        open = true;
        // The price comes first. Without one I know it from the list.
        if (mine.self || i.heard.length || now - mine.said! >= 6) use(i, pay.thing, pay.action, "pay order", ["the " + mine.item + " costs $" + mine.price, STRONG]);
        else stand(i, "my order", ["they tell me the price", STRONG - 2], 2);
        hold(legal, mine.item);
        return;
      }
    }
    if (order?.got !== undefined) return afterwards(i, at, place, now, order);
    if (i.departing || shut(place.id, now) || (i.due && i.due.seconds < 300)) return leave(i, now);
    const want = wish(world, at, place.id, i.hunger, i.thirst, i.full);
    if (!want) return leave(i, now);
    const { sale, why } = want, fact = why[0];
    open = true;
    if (sale.self) {
      if (sale.at && me.spot !== sale.at) return go(i, sale.at, "order", [why]);
      const pay = method(world, sale)!;
      order = { place: place.id, item: sale.item.label, ...(sale.item.use && !fact.startsWith("I need ") && { use: sale.item.use }), price: sale.price, fact, self: true, since: now };
      return use(i, pay.thing, pay.action, "pay order", [fact, why[1] + 2]);
    }
    if (!at.spot) return;
    // Whoever I saw take their thing is not before me any more.
    const second = world.secondsPerTick() ?? 1, served = (who: string) => world.record.some(e => e.kind === "take" && e.agent === who && e.place === place.id && (world.currentTick()! - e.tick) * second <= now - came && at.sales.some(s => s.item.label === e.item));
    const before = seen.filter(who => !world.isStaff(who, place) && world.of(who).spot === at.spot && !served(who));
    if (me.spot !== at.spot) {
      order = undefined;
      if (before.length) {
        queueing ??= now;
        if (now - queueing > PATIENCE * 2) { closed.set(place.id, now); return leave(i, now); }
        return stand(i, "my turn", [name(before[0]!) + " is before me", why[1] + 1]);
      }
      return go(i, at.spot, "order", [why]);
    }
    queueing = undefined;
    if (!staff.some(who => world.of(who).spot === at.spot || at.makes.some(m => m.at === world.of(who).spot))) {
      alone ??= now;
      if (now - alone > PATIENCE * (.5 + .5 * draw("patience"))) { closed.set(place.id, now); alone = undefined; return leave(i, now); }
      return stand(i, "somebody to serve me", [staff.length ? "somebody works here and may come" : "nobody is at the counter", why[1] + 1], 10);
    }
    alone = undefined;
    // We came together, and I heard the other one order first.
    const first = before.find(who => me.heard.some(l => l.speaker && world.who(l.speaker) === who && now - (l.untilSec ?? now) < PATIENCE && (l.untilSec ?? now) >= came && orderedItem(l.text, at)));
    if (first && !order) return stand(i, "my turn", [name(first) + " is before me", why[1] + 1]);
    order ??= { place: place.id, item: sale.item.label, ...(sale.item.use && !fact.startsWith("I need ") && { use: sale.item.use }), price: sale.price, fact, self: false, since: now };
    stand(i, "my order", ["it is my turn", 4], 2);
    hold(legal, order.item);
  }
  /** Somebody who waits for an order does not walk away from it. */
  function hold(legal: Option[], item: string) {
    for (const o of legal) if (o.verb === "go" && !o.goal.startsWith("visit/") || o.session?.open || (o.requiresSec ?? 0) > 60) o.why = [...o.why ?? [], ["I am waiting for my " + item, -STRONG]];
  }
  /** With the thing in the hand: sit down if there is a table, use it, and go on. */
  function afterwards(i: CounterInput, at: Counter, place: WorldPlace, now: number, mine: Order) {
    const { world } = i, me = world.of(id), held = mine.use ? me.items.find(x => x.label === mine.item) : undefined, table = /^(?:table|terrace)(?: \d+)?$/i;
    const seated = table.test(me.spot ?? "");
    open = !mine.used && !mine.lost;
    if (held && !mine.used && !i.departing) {
      const free = place.setup.spots.map(s => s.name).filter(s => table.test(s) && ![...world.handles.keys()].some(who => who !== id && world.placeOf(who)?.id === place.id && world.of(who).spot === s)), time = !i.due || i.due.seconds > 420;
      if (!seated && free.length && time) return go(i, free[Math.floor(draw("table/" + mine.since) * free.length)]!, "sit down", [["a free table", STRONG]]);
      if (seated && !me.sitting && time) use(i, "chair", "sit", "sit down", ["sit down with my " + mine.item, STRONG]);
      if (me.sitting || !seated) use(i, packageLabel(held), mine.use!, "my order", ["my " + mine.item, me.sitting || now - mine.got! > 8 ? STRONG - 1 : 2]);
      return;
    }
    if (!held) mine.used = true;
    if (me.spot === at.spot && now - mine.got! > 8) for (const o of i.legal) if (o.verb === "go") o.why = [...o.why ?? [], ["others want to order", 2]];
    leave(i, now);
  }
  /** Nothing more to do here and no plan that takes me on: home. */
  function leave(i: CounterInput, now: number) {
    const home = spec.home && i.world.places.get(spec.home)?.name, stayed = Math.max(came, order?.got ?? 0), here = i.world.of(id), sits = here.sitting || /^(?:table|terrace)/i.test(here.spot ?? "");
    if (!home || i.due && i.due.seconds < 3600 ) return;
    again = stayed + Math.round(20 + (sits ? 900 : 60) * draw("linger/" + came));
    if (now < again) return;
    go(i, home, "visit/" + spec.home, [["I am done here", 4]]);
  }
  /** Is there something I need that a place sells, and time and money to fetch it? The price lists of the neighbourhood are public. */
  function trip(i: CounterInput, now: number) {
    const { world, view } = i, place = world.placeOf(id), home = place?.id === spec.home;
    if (!place || i.departing || world.activeTasks.has(id) || !home && world.isStaff(id, place) || place.kind === "home" && !home || view.minute < 480 || view.minute > 1260 || i.due && i.due.seconds < 3600) return;
    for (const site of world.places.values()) {
      if (site.id === place.id || site.kind === "home" || shut(site.id, now) || world.isStaff(id, site) || spec.day?.some(l => l.to === site.id && l.at > view.minute)) continue;
      const at = counterOf(world, site), want = at && wish(world, at, site.id, i.hunger, i.thirst, i.full);
      // At home my own kitchen serves thirst and hunger.
      if (want && (!home || want.why[0].startsWith("I need "))) go(i, site.name, "visit/" + site.id, [[want.why[0], want.why[1] - 2]]);
    }
  }
  function options(i: CounterInput): OrderFacts | undefined {
    const { world } = i, now = world.seconds(), place = world.placeOf(id);
    if (place?.id !== here) { here = place?.id; came = now; queueing = alone = undefined; order = undefined; }
    open = false; again = Infinity;
    if (!place || i.view.where(id).moving) return undefined;
    // What I bought for somebody else is not mine to eat.
    if (gifts.size) for (let n = i.legal.length - 1; n >= 0; n--) if (i.legal[n]!.verb === "use" && gifts.has(i.legal[n]!.params.thing ?? "")) i.legal.splice(n, 1);
    const at = place.kind === "home" ? undefined : counterOf(world, place);
    if (at && world.isStaff(id, place)) serve(i, at, place, now);
    else if (at) buy(i, at, place, now);
    if (!order) trip(i, now);
    return order && { item: order.item, price: order.price, fact: order.fact, stage: order.got !== undefined ? "got" : order.paid !== undefined ? "paid" : order.said !== undefined ? "said" : "choose" };
  }
  function remember(o: Option, now: number) {
    if (o.goal === "make order") { const t = tasks.find(x => x.paid !== undefined && x.made === undefined && o.params.action?.endsWith(x.item)); if (t) t.made = now; }
    if (!order) return;
    if (o.goal === "moment/order") order.said ??= now;
    if (o.goal === "pay order") { order.paid = now; if (order.self) order.got = now; }
    if (o.goal === "collect") order.got = now;
    if (o.goal === "my order" && o.verb === "use") order.used = true;
    if (order.got !== undefined && !order.lost) {
      if (/\bfor \p{L}/u.test(onMyList(spec.goal, order.item) ?? "")) gifts.add(order.item);
      bought.add(order.item); if (order.use) bought.add(order.place + "/" + order.use);
    }
  }
  return { options, remember,
    /** Something at the counter is not finished for me. It keeps me awake. */
    open: (now: number) => open || now >= again,
    failed(o: Option) { if (o.goal === "pay order") declined.add(o.params.thing + "/" + o.params.action); },
    clock: checkpoint({ closed, bought, declined, gifts }, () => ({ order, tasks, here, came, queueing, alone, open, again }), state => { ({ order, tasks, here, came, queueing, alone, open, again } = state); }) };
}
