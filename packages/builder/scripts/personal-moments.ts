// The short moments in which a word belongs: at a till, and when somebody comes to see somebody.
// Each person keeps an own view of it: what I saw, what I heard, what I said. Nobody reads what the other will do.
import { tillOf } from "@noopolis/model";
import { counterOf, orderedItem, orderLine } from "./personal-counter.ts";
import { postSpot } from "./society-world-targets.ts";
import { basketTotal } from "./society-shop-checkout.ts";
import { checkpoint } from "./personal-checkpoint.ts";
import { gestureTargets } from "./society-gesture.ts";
import { stockroom } from "./society-work-stock.ts";
import { inReach } from "./personal-surroundings.ts";
import { kindOf, plainMoments, type MomentInfo, type MomentWords, type Move, type Role } from "./personal-moment-words.ts";
import type { Option, OrderFacts, PersonalFacts, Persona, SpeechAct } from "./personal-types.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { World } from "./society-world.ts";

type Why = [fact: string, points: number];
/** What I know of the meeting with one person. Times are seconds of the clock. */
interface Pair { role: Role; since: number; seen: number; room: string; offered: Record<string, number>; mine: Record<string, number>; theirs: Record<string, number>; 
  /** When I saw the payment, how it was paid, and the words of their question. */
  paid?: number; method?: "cash" | "card"; asked?: string; sought?: boolean;
  /** What they ordered from me, with its price. */
  order?: { item: string; price: number };
  /** How many lines I said to them. */
  spoken?: number;
  /** They are not where I last saw them. */
  lost?: boolean }
interface Open { move: Move; from: number; why?: Why[]; info?: MomentInfo }
export interface Around { world: World; now: number; near: PersonalFacts["inEarshot"]; needs: PersonalFacts["needs"]; room: string; exits: readonly string[]; departing: boolean; busy: boolean; due?: number | undefined;
  missing?: string | undefined; drink?: string | undefined; order?: OrderFacts | undefined; legal: Option[]; add: (o: Option) => void; handle: (who: string) => string }

const ACT: Readonly<Record<string, SpeechAct>> = { greet: "greet", bye: "part" };
/** A word belongs here. It stands above what one does on the side, and below nothing that waits a moment. */
const PLACE = 20;
const NODS = new Set(["greet", "thanks", "bye", "seat.yes", "drink.yes"]);
const HELD = new Set(["toilet", "say goodbye", "company/guest"]);
const ROOMS = ["living room", "kitchen"];
/** A guest who was not seen for so long has left. */
const GONE = 2700;
/** Seconds until I look again in the rooms where I did not find them. */
const AGAIN = 90;
const first = (name: string) => name.split(" ")[0] ?? name;

/** `homes`: where the people live whom this person knows. */
export function moments(spec: AgentMindSpec, p: Persona, draw: (key: string) => number, homes: ReadonlyMap<string, string>, words?: MomentWords) {
  const { id } = spec, pairs = new Map<string, Pair>();
  let where: string | undefined, missing: string | undefined, ready: string | undefined, looked: string[] = [], lookedAt = 0, departing = false, order: OrderFacts | undefined;
  const selling = (pair: Pair) => pair.role === "customer" || pair.role === "seller";
  const say = (world: World) => words ?? plainMoments(world.nameOf);
  const unloading = (world: World, who: string) => { const t = world.activeTasks.get(who); return t?.action === "unload the basket" ? t : undefined; };

  function others(world: World): Map<string, Role> {
    const found = new Map<string, Role>(), place = world.placeOf(id);
    if (!place || world.sleeping(id)) return found;
    if (place.kind === "home") {
      const mine = place.id === spec.home;
      for (const [who, home] of homes) if ((mine ? home !== spec.home : home === place.id) && inReach(world, id, who)) found.set(who, mine ? "host" : "guest");
      return found;
    }
    // Who sells is who works the post where people pay, and who buys stands there and does not work here. No title of a role says so.
    const till = world.shopFloor(place) ? "checkout" : place.setup.things.find(t => (!world.changes?.counter || t.at) && t.actions.some(a => a.moves?.to === "place"))?.at?.toLowerCase(), post = postSpot(place)?.toLowerCase();
    const stands = (who: string) => { const spot = world.of(who).spot?.toLowerCase(); return !!spot && (spot === till || spot === post && world.isStaff(who, place)); };
    if (!till || !stands(id)) return found;
    const seller = world.isStaff(id, place);
    for (const who of world.handles.keys()) if (who !== id && stands(who) && world.isStaff(who, place) !== seller && inReach(world, id, who)) found.set(who, seller ? "seller" : "customer");
    return found;
  }
  /** A payment at this till in this moment. Both sides of the counter see it. */
  const payment = (world: World, buyer: string, seconds: number) => {
    const till = tillOf(world.placeOf(id)!.id), tick = world.currentTick() ?? 0, one = world.secondsPerTick?.() ?? 1;
    for (let i = world.record.length - 1; i >= 0; i--) {
      const e = world.record[i]!, ago = (tick - e.tick) * one;
      if (ago > seconds) break;
      if (ago >= 0 && e.kind === "bank" && e.agent === buyer && e.party === till) return { ago, method: e.from === "cash" ? "cash" as const : "card" as const };
    }
    const paid = world.changes?.counter && world.openingPayments?.find(p => p.agent === buyer && p.till === till);
    if (paid) {
      const ago = world.seconds() - paid.at;
      if (ago >= 0 && ago <= seconds) return { ago, method: paid.cash ? "cash" as const : "card" as const };
    }
    return undefined;
  };
  /** What I see and hear now. Called every second, so the time of each thing is my own observation. */
  function notice(world: World, now: number) {
    const place = world.placeOf(id)?.id, me = world.of(id);
    if (place !== where) { pairs.clear(); looked = []; missing = undefined; where = place; }
    const here = others(world), room = world.zoneOf(id) ?? me.spot ?? "";
    for (const [who, role] of here) {
      const pair = pairs.get(who);
      if (!pair) pairs.set(who, { role, since: now, seen: now, room, offered: {}, mine: {}, theirs: {} });
      else {
        pair.seen = now; pair.room = room; delete pair.lost;
        const sale = selling(pair) && pair.paid === undefined ? payment(world, role === "customer" ? id : who, now - pair.since) : undefined;
        if (sale) { pair.paid = now - sale.ago; pair.method = sale.method; }
      }
    }
    for (const [who, pair] of pairs) if (!here.has(who) && now - pair.seen > (selling(pair) ? 20 : GONE)) pairs.delete(who);
    if (!pairs.size) return;
    for (const line of me.heard.slice(-8)) {
      const from = line.speaker && world.who(line.speaker), pair = from ? pairs.get(from) : undefined;
      if (!pair || !line.called || line.toward || line.band !== "clear" || line.untilSec === undefined || line.untilSec > now || line.read) continue;
      const counter = world.changes?.counter && pair.role === "seller" ? counterOf(world, world.placeOf(id)) : undefined, wanted = counter && orderedItem(line.text, counter);
      if (wanted) { pair.theirs.order = line.untilSec; pair.order = { item: wanted.item.label, price: wanted.price }; line.read = true; continue; }
      const move = say(world).momentOf(line.text, from ?? undefined);
      if (!move) continue;
      pair.theirs[kindOf(move)] = line.untilSec;
      if (kindOf(move) === "ask") pair.asked = line.text.toLowerCase();
      line.read = true;
    }
    for (const nod of me.gestures ?? []) { const pair = pairs.get(nod.from); if (pair && nod.at >= pair.since && !pair.theirs.greet) pair.theirs.greet = nod.at; }
  }
  /** Which words fit now, by what this person saw, heard and did. Each has its own second from which it comes to mind. */
  function open(world: World, now: number, who: string, pair: Pair): Open[] {
    const { mine, theirs, role, since, paid } = pair, out: Open[] = [], quick = (key: string, most: number) => Math.round(most * draw("moment/" + key + "/" + since));
    const put = (move: Move, from: number, until: number, more: Omit<Open, "move" | "from"> = {}) => {
      const kind = kindOf(move);
      if (now <= until && mine[kind] === undefined && (pair.offered[move] ?? 0) < 2) out.push({ move, from, ...more });
    };
    const answer: Why = ["they spoke to me", 4], kind = selling(pair) ? "till" : "visit", met = Math.max(mine.greet ?? 0, theirs.greet ?? 0);
    const atWork = role === "customer" ? unloading(world, id) : role === "seller" ? unloading(world, who) : undefined;
    if (theirs.greet !== undefined) put(`${kind}.greet.back`, theirs.greet + 1, theirs.greet + 15, { why: [answer] });
    else if (kind === "visit") put("visit.greet", since + quick("greet", 2), since + 90, { why: [role === "guest" ? ["I came to see them", 3] : ["they came to me", 2]] });
    else if (atWork || !world.shopFloor(world.placeOf(id)) && paid === undefined) put("till.greet", since + 1 + quick("greet", 3), since + 15);
    if (theirs.bye !== undefined) put(`${kind}.bye.back`, theirs.bye, theirs.bye + 12, { why: [answer] });
    if (role === "customer") {
      if (atWork && missing) put("till.ask", Math.max(since + 6, met + 2), since + 60, { info: { item: missing }, why: [["it was on my list", 1]] });
      if (paid !== undefined) put("till.pay", paid, paid + 2, { why: [["the money says it", -12]], info: pair.method ? { method: pair.method } : {} });
      if (order?.stage === "choose" && now - since >= (met ? 2 : 6)) put("till.order", now, now, { info: { item: order.item }, why: [[order.fact, 8]] });
      if (paid !== undefined && theirs.bye === undefined && (!order || order.stage === "got")) put("till.bye", theirs.thanks === undefined ? paid + 4 : theirs.thanks + 1, paid + (order ? 300 : 30));
    } else if (role === "seller") {
      const floor = world.shopFloor(world.placeOf(id)), left = atWork ? atWork.startedSec + atWork.durationSec - now : Infinity, price = floor ? basketTotal(floor, who) : 0;
      if (theirs.ask !== undefined) {
        const more = stockroom(world, id).some(s => s.item.toLowerCase().split(/[^a-z]+/).some(w => w.length > 2 && pair.asked?.includes(w)));
        if (mine["ask.yes"] === undefined && mine["ask.no"] === undefined) put(more ? "till.ask.yes" : "till.ask.no", theirs.ask + 1, theirs.ask + 15, { why: [answer] });
      }
      if (pair.order && theirs.order !== undefined && paid === undefined) put("till.total", theirs.order + 1, theirs.order + 20, { info: { price: "$" + pair.order.price }, why: [["what it costs", 3]] });
      if (left <= 3 && price && paid === undefined) put("till.total", now, now, { info: { price: "$" + price }, why: [["what it costs", 3]] });
      if (paid !== undefined) put("till.thanks", paid + 1 + quick("thanks", 1), paid + 12);
    } else if (role === "guest") {
      if (theirs.seat !== undefined && mine["seat.yes"] === undefined && mine["seat.no"] === undefined) for (const yes of [true, false])
        put(yes ? "visit.seat.yes" : "visit.seat.no", theirs.seat + 1, theirs.seat + 15, { why: [answer, yes ? ["I like to sit down", 2] : ["I can't stay long", 6 * draw("moment/stay/" + since) - 2]] });
      if (theirs.drink !== undefined && mine["drink.yes"] === undefined && mine["drink.no"] === undefined) for (const yes of [true, false])
        put(yes ? "visit.drink.yes" : "visit.drink.no", theirs.drink + 1, theirs.drink + 15, { why: [answer, yes ? ["a drink would be good", 2] : ["I don't need one", 6 * draw("moment/drink/" + since) - 2]] });
      if (departing && theirs.bye === undefined) put("visit.bye", now, now, { why: [["I am leaving", 4]] });
    } else {
      if (met && !world.activeTasks.has(who)) put("visit.seat", met + 4 + quick("seat", 4), met + 120, { why: [["they stand here", 1]] });
      const drink = world.activeTasks.has(who) || !met ? undefined : ready;
      if (drink) put("visit.drink", met + 25, met + 900, { info: { drink }, why: [["it is ready", 1]] });
    }
    return out;
  }
  /** Somebody speaks now: I let them finish. */
  const quiet = (world: World) => !world.speech.voices(id).length;
  /** I work here, and somebody puts goods down where people pay while I do something elsewhere in the shop. */
  function wanted(world: World) {
    const place = world.placeOf(id), task = world.activeTasks.get(id);
    if (!place || !task || !world.isStaff(id, place) || !world.shopFloor(place) || world.of(id).spot?.toLowerCase() === "checkout" || task.startedSec + task.durationSec - world.seconds() <= 5) return false;
    return [...world.handles.keys()].some(who => who !== id && !world.isStaff(who, place) && !!unloading(world, who) && world.inSight(id, who));
  }
  function due(world: World, now: number) {
    notice(world, now);
    return wanted(world) || pairs.size > 0 && quiet(world) && [...pairs].some(([who, pair]) => pair.seen === now && open(world, now, who, pair).some(o => o.from <= now));
  }
  function options(a: Around) {
    const { world, now, add, legal } = a;
    missing = a.missing ?? missing; departing = a.departing; ready = a.drink; order = a.order;
    const waiting = [...pairs.values()].filter(x => selling(x) && x.seen === now).length > 1;
    for (const [who, pair] of pairs) if (pair.seen === now && quiet(world)) for (const { move, from, why = [], info } of open(world, now, who, pair)) {
      if (from > now) continue;
      pair.offered[move] = (pair.offered[move] ?? 0) + 1;
      const kind = kindOf(move), key = "moment/" + kind + "/" + pair.since, other = a.near.find(n => n.id === who), elsewhere = selling(pair) && move !== "till.order" && draw(key + "/aside") < .06 + .12 * a.needs.tiredness;
      const common: Why[] = [["a word belongs here", PLACE], ...why, ...(elsewhere ? [["my mind is elsewhere", -PLACE] as Why] : [])];
      const spoken: Why[] = [["my way of talking", 2.5 + 8 * (p.sociability - .5)], ["relationship", 3 * (other?.warmth ?? 0)], ["the mood of the moment", 5 * (2 * draw(key) - 1)],
        ...(pair.role === "customer" && pair.spoken ? [["I have said enough here", -2.5 * pair.spoken] as Why] : []),
        ...(pair.role === "seller" ? [["my post", 3 * p.diligence] as Why] : []), ...(selling(pair) && waiting ? [["somebody waits", -2] as Why] : []), ...(a.due !== undefined && a.due < 90 && kind !== "bye" ? [["little time", -2] as Why] : [])];
      const lines = move === "till.order" ? [orderLine(info!.item!)] : say(world).momentLines(move, who, { ...info, waiting, as: pair.role, since: pair.since }), topic = selling(pair) ? "till" as const : "visit" as const;
      const talk = (rows: Why[]) => rows.map(([fact, points]) => ({ fact, points }));
      if (lines?.length) add({ verb: "say", params: { to: a.handle(who) }, goal: "moment/" + kind, drive: "company", finish: true, talk: talk([...common, ...spoken]),
        speech: { act: move.endsWith("greet.back") ? "answer" : ACT[kind] ?? "tell", topic, listener: who, fact: move, lines } });
      if (NODS.has(kind) && gestureTargets(world, id).includes(a.handle(who))) add({ verb: "use", params: { thing: a.handle(who), action: "nod" }, goal: "moment/" + kind, drive: "company", finish: true, target: who,
        talk: talk([...common, ["a nod is enough", 8 * (.5 - p.sociability)]]) });
    }
    for (const o of legal) {
      const pair = o.speech && o.talk && !o.goal.startsWith("moment/") ? pairs.get(o.speech.listener) : undefined;
      // First the hello, then the rest.
      if (pair && !selling(pair) && pair.mine.greet === undefined && now - pair.since < 15 && !o.speech?.source) o.talk = [...o.talk!, { fact: "I have not said hello yet", points: -8 }];
      if (o.goal === "serve") o.why = [...o.why ?? [], ["they want to pay", 6]];
    }
    stay(a, legal, add);
  }
  /** Who comes to see somebody wants to be with them, and who has a guest does not leave them alone for long. */
  function stay({ world, now, room, exits, busy, near }: Around, legal: Option[], add: (o: Option) => void) {
    const place = world.placeOf(id);
    if (place?.kind !== "home" || busy) return;
    const hosts = [...homes].filter(([, home]) => home === place.id), guest = place.id !== spec.home && hosts.length > 0;
    for (const x of pairs.values()) if (!selling(x) && x.seen !== now && x.room === room && !x.lost) { x.lost = true; looked = []; }
    const visits = [...pairs].filter(([, x]) => !selling(x) && !x.lost && x.mine.bye === undefined && x.theirs.bye === undefined), [who, pair] = visits.find(([, x]) => x.seen === now) ?? visits.sort((a, b) => b[1].seen - a[1].seen)[0] ?? [];
    const go = (to: string, goal: string, why: Why[]) => { if (to !== room && exits.includes(to)) add({ verb: "go", params: { to }, goal, drive: "company", finish: false, why }); };
    if (!who || !pair) {
      // They are not in this room. I came to see them, or I heard them come in at my own door. I can only look, and look again after a while.
      const there = (guest ? hosts : place.id === spec.home ? [...homes].filter(([x, home]) => home !== spec.home && world.placeOf(x)?.id === place.id) : []).map(([x]) => x), sought = there[0];
      if (!sought || departing || there.some(x => pairs.get(x)?.mine.bye !== undefined || pairs.get(x)?.theirs.bye !== undefined)) return;
      if (!looked.includes(room)) { looked.push(room); lookedAt = now; }
      if (ROOMS.every(x => looked.includes(x)) && now - lookedAt > AGAIN) looked = [room];
      const name = first(world.nameOf(sought)), fact = guest ? "I came to see " + name : name + " came in at my door";
      for (const to of ROOMS) if (!looked.includes(to)) go(to, "company/guest", [[fact, guest ? 7 : 5]]);
      for (const o of legal) if (o.verb === "use" && !o.talk && !HELD.has(o.goal) && (o.session?.open || (o.requiresSec ?? 0) > 60)) o.why = [...o.why ?? [], [fact, guest ? -4 : -3]];
      return;
    }
    const name = first(world.nameOf(who)), warmth = near.find(n => n.id === who)?.warmth ?? (spec.ties?.find(t => t.other === who)?.strength ?? 2.5) / 5;
    const fact = guest ? "I came to see " + name : name + " is here to see me", pull = (guest ? 4.5 : 3.2) * (.6 + .5 * warmth);
    if (pair.seen !== now) {
      if (departing) {
        if (guest && !pair.sought) { pair.sought = true; go(pair.room, "say goodbye", [["I have not said goodbye to " + name, PLACE]]); }
        return;
      }
      go(pair.room, "company/guest", [[fact, pull]]);
    }
    for (const o of legal) {
      if (o.speech || o.talk || HELD.has(o.goal) || o.goal.startsWith("visit/")) continue;
      const leaves = o.verb === "go" && o.params.to !== pair.room, alone = o.verb === "use" && pair.seen !== now && (o.session?.open || (o.requiresSec ?? 0) > 60);
      if (leaves || alone) o.why = [...o.why ?? [], [fact, -pull]];
      else if (o.target === who && o.verb === "use") o.why = [...o.why ?? [], [fact, pull / 2], ...(pair.mine["seat.yes"] !== undefined ? [["they offered me a seat", 2] as Why] : [])];
      else if (/^(?:drink|pour)$/.test(o.goal) && now - (pair.mine["drink.yes"] ?? -Infinity) < 300) o.why = [...o.why ?? [], ["they offered me a drink", 4]];
    }
  }
  function remember(o: Option, now: number) {
    const who = o.speech?.listener ?? o.target;
    if (!o.goal.startsWith("moment/") || !who) return false;
    const kind = o.goal.slice(7), pair = pairs.get(who);
    if (pair) { pair.mine[kind] = now; if (o.speech) pair.spoken = (pair.spoken ?? 0) + 1; }
    // A hello or a goodbye is for everybody who stands there.
    if (kind === "greet" || kind === "bye") for (const x of pairs.values()) if (x.seen === now && !selling(x)) x.mine[kind] ??= now;
    return true;
  }
  const clock = checkpoint({ pairs }, () => ({ where, missing, looked, lookedAt, departing, ready, order }), state => { ({ where, missing, looked, lookedAt, departing, ready, order } = state); });
  return { clock, due, wanted, notice, options, remember,
    /** In such a moment greetings and goodbyes have one owner. */
    owns: (who: string) => pairs.has(who),
    /** As seller: what was ordered from me and whether it is paid. As customer: my order, once I heard the price. */
    orders: () => [...pairs].flatMap(([who, x]) => x.order ? [{ who, item: x.order.item, at: x.theirs.order!, ...(x.paid !== undefined && { paid: x.paid }) }] : x.role === "customer" && order && x.theirs.total !== undefined ? [{ who, item: order.item, at: x.theirs.total }] : []) };
}
