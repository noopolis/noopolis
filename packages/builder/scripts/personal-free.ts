import { checkpoint, sections } from "./personal-checkpoint.ts";
import { personalExp } from "./personal-decay.ts";
// Time of one's own. Somebody who is awake and has nothing due does something all the same: what lies in reach,
// what fits this person, or simply being near somebody they like. Nothing here is dealt out: every act has its reasons
// from this person's own things, temper, tiredness and sight, and loses its appeal while it goes on.
import { openPlaces, type Seat } from "./society-open-work.ts";
import { atEase } from "./personal-light.ts";
import { dishWork } from "./personal-dishes.ts";
import { postActs, tradeActs } from "./personal-post.ts";
import { waitingActs } from "./personal-waiting.ts";
import { relationTo } from "./personal-expression.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { HomeTask } from "./society-task-state.ts";
import type { World } from "./society-world.ts";
import type { Drive, Needs, Option, PersonalFacts, Persona } from "./personal-types.ts";

/** Minutes until most of the appeal is gone, minutes until most of it is back, and the usual length of one sitting. */
interface Course { tires: number; back: number; from: number; to: number }
const courses: Readonly<Record<string, Course>> = {
  read: { tires: 50, back: 100, from: 12, to: 45 }, watch: { tires: 65, back: 120, from: 15, to: 55 }, "look outside": { tires: 7, back: 75, from: 1, to: 5 },
  music: { tires: 45, back: 110, from: 15, to: 45 }, drawing: { tires: 50, back: 100, from: 15, to: 50 }, writing: { tires: 45, back: 100, from: 15, to: 45 },
  laptop: { tires: 55, back: 100, from: 20, to: 60 }, sewing: { tires: 55, back: 100, from: 20, to: 60 },
  "free/phone": { tires: 22, back: 55, from: 3, to: 14 }, "free/near": { tires: 30, back: 75, from: 5, to: 20 }, "free/rest": { tires: 12, back: 90, from: 3, to: 12 },
  "free/tidy": { tires: 11, back: 300, from: 4, to: 13 }, "free/table": { tires: 5, back: 60, from: 3, to: 9 }, "free/bed": { tires: 2, back: 900, from: 1, to: 3 },
  "free/play": { tires: 40, back: 60, from: 8, to: 30 }, "free/smoke": { tires: 6, back: 95, from: 4, to: 8 }, "free/pastime": { tires: 40, back: 100, from: 10, to: 35 },
};
/** Each small job at a post has its own course. */
const atPost: Course = { tires: 3, back: 45, from: 1, to: 4 };
/** Waiting is long and calm. */
const waiting: Course = { tires: 15, back: 60, from: 4, to: 15 };
const courseOf = (goal: string): Course | undefined => courses[goal] ?? (goal.startsWith("free/post/") ? atPost : goal.startsWith("free/wait/") ? waiting : undefined);
/** What a thing in the own hands is good for when nothing else is asked. */
const pastimes: readonly [RegExp, string][] = [[/\bcards?\b(?<!\b(?:debit|credit|bank|id) cards?)/i, "lay out the cards"], [/\b(?:crossword|sudoku|puzzle)\b/i, "work on the puzzle"], [/\b(?:radio|headphones|record player)\b/i, "listen to music"],
  [/\b(?:magazine|newspaper|comic)\b/i, "leaf through the paper"], [/\b(?:knitting|crochet|yarn|wool)\b/i, "knit a few rows"], [/\b(?:diary|journal)\b/i, "write in the diary"], [/\b(?:chess|board game|dominoes)\b/i, "set up the board"],
  [/\b(?:guitar|harmonica|flute)\b/i, "strum a little"], [/\b(?:toy|doll|lego|blocks|marbles)\b/i, "play with the toys"], [/\b(?:camera|binoculars)\b/i, "look through the lens"]];
const beside: Readonly<Record<string, string>> = { draw: "watch $ draw", sketch: "watch $ draw", cook: "keep $ company at the stove", practice: "listen to $ play", play: "listen to $ play", "sew mask": "watch $ sew", hem: "watch $ sew" };
/** Where one sits down for it. The first one that is free and near wins by this person's own liking. */
const seatsFor: Readonly<Record<string, readonly [room: string, thing: string][]>> = {
  "free/phone": [["living room", "sofa"], ["kitchen", "table"], ["bedroom", "bed"]], "free/rest": [["living room", "sofa"], ["bedroom", "bed"], ["kitchen", "table"]],
  "free/play": [["living room", "sofa"], ["bedroom", "bed"]], "free/smoke": [["living room", "window"]], "free/pastime": [["kitchen", "table"], ["living room", "sofa"]],
  "free/table": [["kitchen", "table"]], "free/bed": [["bedroom", "bed"]],
};
const sitting: Readonly<Record<string, string>> = { sofa: "sit back", bed: "stretch out", table: "sit for a while" };

interface Input {
  world: World;
  needs: Needs;
  near: PersonalFacts["inEarshot"];
  seats: readonly Seat[] | undefined;
  exits: readonly string[];
  due: number | undefined;
  /** Somebody stands at the till. */
  awaited?: boolean;
  worried?: boolean;
  departing: boolean;
  likes: (goal: string) => boolean;
  legal: readonly Option[];
  add: (o: Option) => void;
}
type Why = [fact: string, points: number];

export function freeTime(spec: AgentMindSpec, p: Persona, draw: (key: string) => number, exact = true) {
  const { id } = spec, child = (spec.age ?? 18) < 13, names = (world: World, who: string) => world.nameOf(who).split(" ")[0]!;
  const had = new Map<string, { level: number; at: number }>(), times = new Map<string, number>(), seen = new Map<string, { room: string; at: number }>(), stirred = new Map<string, number>();
  const dishes = dishWork(spec, p, draw);
  let calm = false;
  let doing: { goal: string; since: number; length: number } | undefined, washed = -Infinity, made = false;
  const own = (goal: string) => .65 + .8 * draw("course/" + goal);
  /** How much of this activity I have had, from 0 to 1. It rises while it goes on and fades afterwards. */
  function level(goal: string, now: number) {
    const c = courseOf(goal);
    if (!c) return 0;
    const last = had.get(goal), since = doing?.goal === goal ? doing.since : now, before = last ? last.level * personalExp(-(since - last.at) / (60 * c.back * own("back/" + goal)), exact) : 0;
    return 1 - (1 - before) * personalExp(-Math.max(0, now - since) / (60 * c.tires * own(goal)), exact);
  }
  function settle(now: number, active: boolean) {
    if (!doing || active) return;
    const { goal, since, length } = doing, until = Math.min(now, since + length);
    had.set(goal, { level: level(goal, until), at: until });
    doing = undefined;
  }
  /** One sitting. The next one differs, and is shorter while I have had much of it. */
  function oneSitting(goal: string, now: number, due: number | undefined) {
    const c = courseOf(goal)!, size = draw(goal + "/" + (times.get(goal) ?? 0) + "/sitting");
    return Math.min(due === undefined ? Infinity : due - 45, Math.round(60 * (c.from + (c.to - c.from) * size) * (1 - .45 * level(goal, now))));
  }
  function options({ world, needs, near, seats, exits, due, departing, awaited, worried, likes, legal, add }: Input): Record<string, number> {
    const now = world.seconds(), task = world.activeTasks.get(id), me = world.of(id), place = world.placeOf(id), room = world.zoneOf(id) ?? "";
    settle(now, !!task);
    calm = world.changes.waiting;
    for (const n of near) seen.set(n.id, { room, at: now });
    for (const [who, s] of seen) if (s.at !== now && s.room === room) seen.delete(who);
    const levels = () => Object.fromEntries([...had.keys()].map(goal => [goal, Math.round(1000 * level(goal, now)) / 1000]).filter(([, l]) => (l as number) > .02)) as Record<string, number>;
    if (task || departing || !place || world.of(id).outside) return levels();
    const { home, stations, remaining } = openPlaces(world, id, seats), mine = home && place.id === spec.home;
    if (!home && !stations.length) return levels();
    const dear = near.filter(n => n.familiar && n.warmth >= .5).sort((a, b) => b.warmth * (.6 + draw("dear/" + b.id)) - a.warmth * (.6 + draw("dear/" + a.id)))[0];
    const company: Why[] = dear ? [[names(world, dear.id) + " is here", .9 * dear.warmth * needs.company]] : [];
    const use = (goal: string, thing: string, label: string, drive: Drive, why: Why[], other?: string, lasts?: number) => {
      const seconds = remaining(thing, label) ?? lasts ?? oneSitting(goal, now, due);
      if (seconds < 50) return;
      add({ verb: "use", params: { thing, action: label }, goal, drive, finish: true, requiresSec: seconds, why, ...(other && { target: other }),
        session: { action: label, durationSec: seconds, elapsedSec: 0, open: true, easy: true, ...(other && { with: other }) } });
    };
    const go = (goal: string, to: string, drive: Drive, why: Why[]) => { if (exits.includes(to) && !legal.some(o => o.verb === "go" && o.goal === goal)) add({ verb: "go", params: { to }, goal, drive, finish: false, why }); };
    /** Here if there is a place for it in this room, otherwise where I like to do it. */
    const settleDown = (goal: string, label: string | ((thing: string) => string), drive: Drive, why: Why[]) => {
      const name = typeof label === "string" ? () => label : label;
      if (!home) { use(goal, stations[0]!, name(stations[0]!), drive, why); return; }
      const all = [...seatsFor[goal]!].sort((a, b) => draw(goal + a[1]) - draw(goal + b[1])), here = all.find(([r, t]) => r === room && stations.includes(t));
      if (here) use(goal, here[1], name(here[1]), drive, [...why, ...company]);
      if (mine && all[0]![0] !== room) go(goal, all[0]![0], drive, why);
    };
    const phone = me.items.some(i => /^phone$/i.test(i.label));
    if (phone) settleDown("free/phone", p.sociability > .6 ? "write messages on the phone" : p.openness > .6 ? "read on the phone" : "scroll on the phone", "curiosity", [["my phone", -.5 + .8 * p.sociability]]);
    settleDown("free/rest", thing => home ? sitting[thing]! : "take a breather", "tiredness", [["nothing else to do", .6 - .6 * p.diligence]]);
    if (dear && home) {
      const act = world.workInSight(id).entries.find(e => e.agent === dear.id)?.action ?? "", name = names(world, dear.id);
      const label = /^play\b(?!$)/.test(act) ? "play with " + name : (beside[act] ?? "sit with $").replace("$", name);
      const t = stations.find(s => s === "sofa" || s === "table" || s === "bed");
      const tie = relationTo(spec, dear.id);
      if (t) use("free/near", t, label, "company", [["I like to be with " + name, 1.6 * dear.warmth - .9 + (tie === "child" || tie === "partner" ? .3 : 0)]], dear.id);
    }
    if (!home) {
      const shop = place.kind === "shop", spot = stations[0]!, signs = place.setup.signs.filter(s => s.big || !s.at || s.at === me.spot).map(s => s.text);
      for (const act of world.changes.things ? postActs(me.items, signs, spot, shop) : tradeActs(spec, spot, shop)) use("free/post/" + act, spot, act, "duty", [["my post", .9 * p.diligence - .8]]);
      if (me.items.some(i => /\bbook\b/i.test(i.label) && !/drawing|sketch/i.test(i.label))) use("read", stations[0]!, "read a few pages", "curiosity", [["my book", 0]]);
      const others = [...world.handles.keys()].filter(who => who !== id && world.inSight(id, who)).length;
      if (world.changes.waiting && !awaited) for (const w of waitingActs({ spot, shop, others, items: me.items, needs, worried: !!worried }, p)) use(w.goal, spot, w.act, w.drive, w.why);
      return levels();
    }
    // Tired people like something that goes on by itself. Company makes a pastime better.
    const easy: Why[] = [["tired, and this is easy", 1.8 * needs.tiredness]];
    for (const o of legal) if (!o.speech && !o.why && o.verb === "use" && courses[o.goal]) o.why = [...o.goal === "watch" ? easy : [], ...company];
    const standing = world.changes.dishes && home && dishes(world, room, needs.tiredness);
    if (standing && standing.room === room && stations.length) use("free/table", stations.includes("table") ? "table" : stations[0]!, standing.label, "duty", standing.why, undefined, standing.seconds);
    else if (standing && standing.room !== room) go("free/table", standing.room, "duty", standing.why);
    if (!mine) return levels();
    if (!dear) {
      const last = [...seen].filter(([who, s]) => now - s.at < 7200 && world.nameOf(who) && s.room !== room && (spec.ties?.find(t => t.other === who)?.strength ?? 0) >= 3).sort((a, b) => b[1].at - a[1].at)[0];
      if (last) go("free/near", last[1].room, "company", [["I last saw " + names(world, last[0]) + " there", 0]]);
    }
    for (const goal of ["watch", "look outside", "read"]) if (room !== "living room" && likes(goal)) go(goal, "living room", "curiosity", goal === "watch" ? easy : []);
    if (child) settleDown("free/play", thing => thing === "bed" ? "play on the bed" : "play on the floor", "curiosity", [["a game of my own", 1.2]]);
    const toy = me.items.flatMap(i => pastimes.filter(([re]) => re.test(i.label)).map(([, act]) => act))[0];
    if (toy) settleDown("free/pastime", toy, "curiosity", [["my own things", .6]]);
    if (!child && me.items.some(i => /cigarette|tobacco/i.test(i.label))) settleDown("free/smoke", "smoke at the window", "comfort", [["a smoke", .5]]);
    const ate = me.finished?.get("eat") ?? -Infinity;
    if (!world.changes.dishes && ate > washed && now - ate < 10800 && !child) settleDown("free/table", "clear the table and wash up", "duty", [["my own dishes", .4 + 1.2 * p.diligence]]);
    // Nobody else's bed, and only while the day is young.
    if (!made && world.minute() % 1440 < 780) settleDown("free/bed", "make the bed", "duty", [["an unmade bed", 1.6 * p.diligence - .6]]);
    const t = stations.find(s => s === "sofa" || s === "table" || s === "bed");
    if (t && room && !child) use("free/tidy", t, "tidy the " + room, "duty", [["I like order", 3 * p.diligence - 2.6]]);
    return levels();
  }
  function remember(o: Option, now: number, active: boolean) {
    if (o.verb !== "use" || o.speech || !courseOf(o.goal)) return;
    settle(now, false);
    if (!active) return;
    times.set(o.goal, (times.get(o.goal) ?? 0) + 1);
    doing = { goal: o.goal, since: now, length: o.session?.durationSec ?? o.requiresSec ?? 0 };
    if (o.goal === "free/table") washed = now;
    if (o.goal === "free/bed") made = true;
  }
  /** A real reason to get up from something light. The same reason counts once in a while only. */
  function stirs(f: PersonalFacts, task: HomeTask | undefined, aim?: string): string | undefined {
    if (!atEase(task)) return;
    const why = f.nearby?.guests.some(g => g.at === "checkout") ? "a customer came" : (f.care?.bladder ?? 0) > .79 ? "needed the toilet" : f.care?.sleepy ? "got sleepy" : f.meal?.appetite || f.meal?.request ? "got hungry" : aim ? "had something to do" : undefined;
    const key = why + (why === "had something to do" ? aim! : ""), till = "a customer came";
    // Every new customer counts.
    if (calm && why !== till) stirred.delete(till);
    if (!why || f.now - (stirred.get(key) ?? -Infinity) < 1500) return;
    stirred.set(key, f.now);
    return why;
  }
  return { options, clock:sections({dishes:dishes.clock,local:checkpoint({had,times,seen,stirred},()=>({doing,washed,made,calm}),state=>{({doing,washed,made,calm}=state);})}), remember, stirs, level, sitting: (goal: string, now: number) => courses[goal] && oneSitting(goal, now, undefined) };
}
