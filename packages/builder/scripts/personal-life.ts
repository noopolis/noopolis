import { checkpoint, sections } from "./personal-checkpoint.ts";
// One private life while the clock runs. It reads the record, this person's own acts and what this person sees here.
import { again, stepFor, urgency, type Step } from "./personal-life-acts.ts";
import { dueNow, pieceOf } from "./personal-life-steps.ts";
import type { Aim, Life, LifeProfile, Worry } from "./personal-life-types.ts";
import { inOwnVoice, post, tempoOf } from "./personal-life-tempo.ts";
import { atEase, isLight } from "./personal-light.ts";
import { openPlaces, type Seat } from "./society-open-work.ts";
import { getsUp, visitWant } from "./personal-visit.ts";
import type { World } from "./society-world.ts";
import type { HomeTask } from "./society-task-state.ts";
import type { LifeFacts, LifePull, Option, PersonalFacts, SessionLength } from "./personal-types.ts";

/** How strongly a private life pulls. One table, chosen in the screen of 1 January 2027. */
export const pulls = { aim: 5.2, order: .45, share: 1.6, time: 1, gravity: .55, role: 1.8, worries: true, returns: true, ties: true, visits: true, seeks: true };
const QUIET = new Set(["read", "watch", "rest", "look outside", "lie down"]);
const rooms = ["kitchen", "living room", "bedroom"] as const;
export const aimGoal = (id: string) => "life/" + id;

/** How a worry shows from outside, by this person's own manner. What it is about does not show. */
const ponder = (l: Life, at: string) => l.manner.patience < 0 ? "pace up and down" : l.manner.talk > 0 ? "mutter under the breath" : at === "window" || at === "stove" || at === "sink" ? "stand and think" : "sit and think";

export interface LifeContext {
  now: number;
  minute: number;
  home: boolean;
  room: string;
  exits: readonly string[];
  /** Places to work at in this room, free as far as this person can see. */
  stations: readonly string[];
  uses: Readonly<Record<string, readonly string[]>>;
  /** People this person sees here and can talk to. */
  near: readonly string[];
  phone: boolean;
  busy: boolean;
  /** Free for an own plan, or interrupted by a worry. Otherwise only the distance to people counts. */
  mine: boolean;
  departing: boolean;
  /** Seconds until this person has to leave. */
  due?: number | undefined;
  /** A customer stands at the till. */
  awaited?: boolean | undefined;
  remaining: (thing: string, action: string) => number | undefined;
  /** Does the ordinary day offer an act for this goal here and now? */
  offered?: (goal: string) => boolean;
  /** Going to see somebody counts as much as the worry weighs. */
  weighed?: boolean;
}

/** One person's record with the profile it was read from, and who lives in the same home.
 * Level 1 is the form of rule 20. Level 2 shares the day: care owns rest and washing, errands own groceries, meals own food, and a session is a piece of work. */
export interface LifeRecord { life: Life; profile: LifeProfile; household: ReadonlySet<string>; level: 1 | 2; home?: string }
/** What the ordinary day already does for an aim. These words are the goals of its acts. */
export const dayWork = (life: Life) => life.aims.flatMap(a => a.how === "work" && a.known && !once.has(a.known) ? [a.known] : []);
const once = new Set(["eat", "drink", "wash"]), inTheDay = new Set(["drawing", "writing", "read", "music", "sewing", "laptop", "cut", "budget", "watch"]);

export function lifeMind(id: string, { life, profile: p, household, level, home }: LifeRecord, draw: (key: string) => number) {
  const whole = level === 2, tempo = tempoOf(level), duty = whole ? post(draw) : undefined;
  const steps = new Map(life.aims.flatMap(a => { const s = whole ? pieceOf(p, a, draw) : stepFor(p, life, a, draw); return s ? [[a.id, s] as const] : []; }));
  const resting = new Map<string, number>(), pieces = new Map<string, number>();
  const met = new Set<string>(), worries = [...life.worries];
  const refuses = whole ? life.aims.flatMap(a => a.how === "refuse" && a.known ? [a.known] : []) : [];
  let served: Readonly<Record<string, LifePull>> = {};
  const spent = new Map<string, number>(), ended = new Map<string, number>(), looked = new Map<string, number>(), moved = new Map<string, number>();
  const worried = new Map<string, number>(), unanswered = new Map<string, number>();
  let start: number | undefined, doing: { aim: string; since: number; length: number; with?: string } | undefined, mind: Worry | undefined, mindAt = -(whole ? tempo.worry(draw, 0) : 400) * draw("worry first");
  let times = 0;
  /** The last act that I began beside somebody. A nod or a word in between does not end it. */
  let beside: { who: string; act: string } | undefined;
  /** An own aim that presses while this person does something light. */
  let calling: string | undefined;
  const openAims = life.aims.filter(a => a.how === "open" || a.how === "keep" || a.how === "want" && !a.toward || a.how === "other" && !steps.has(a.id) || whole && a.how === "work" && !a.label && !a.known);

  /** What is left of this piece. In the first form the second time takes less. */
  const length = (s: Step, a: Aim) => whole ? Math.max(60, Math.round(s.seconds - (spent.get(a.id) ?? 0) % s.seconds)) : Math.round(s.seconds * (spent.get(a.id) ? .6 : 1));
  const total = (s: Step) => tempo.total(s.seconds, s.rounds);
  function done(a: Aim, now: number) {
    const back = whole ? a.time?.every ? a.time.every * 60 : tempo.back(a, draw) : again(a, p), at = ended.get(a.id);
    if (at === undefined) return false;
    if (back && now - at >= back) { ended.delete(a.id); spent.delete(a.id); return false; }
    return true;
  }
  function pullOf(a: Aim, c: LifeContext): LifePull | undefined {
    const time = whole ? dueNow(a, c.minute) : urgency(a, p, c.minute);
    if (time === undefined || done(a, c.now) || (resting.get(a.id) ?? 0) > c.now) return;
    const own = worries.find(w => w.aim === a.id), place = life.aims.indexOf(a), s = steps.get(a.id);
    const share = s ? (spent.get(a.id) ?? 0) / total(s) : 0;
    return { aim: a.id, want: pulls.aim - pulls.order * Math.min(3, place) - pulls.share * share, ...(time && pulls.time && { time: time * pulls.time }), ...(own && pulls.worries && { worry: own.id, weight: own.weight }) };
  }
  /** Own acts only. A task that stops early still counts the time that went into it. */
  function settle(now: number, active: boolean) {
    if (!doing || active) return;
    const time = Math.min(doing.length, Math.max(0, now - doing.since)), sum = (spent.get(doing.aim) ?? 0) + time, s = steps.get(doing.aim);
    spent.set(doing.aim, sum);
    if (!s || sum >= total(s) - 2) {
      ended.set(doing.aim, now);
      // Asked more than once, and as far as I know nothing came of it.
      if (s?.aim.how === "other") worries.push({ id: "let-down-" + worries.length, words: s.aim.words, weight: 2, ...(s.aim.person && { who: s.aim.person }) });
    }
    else if (whole && time >= doing.length - 2) {
      const n = (pieces.get(doing.aim) ?? 0) + 1;
      pieces.set(doing.aim, n);
      resting.set(doing.aim, now + tempo.between(s.aim, n, draw));
    }
    doing = undefined;
  }

  function options(c: LifeContext, add: (o: Option) => void): LifeFacts {
    settle(c.now, c.busy);
    const ties = (how: Aim["how"]) => pulls.ties ? life.aims.flatMap(a => a.how === how && a.person?.id && !done(a, c.now) ? [a.person.id] : []) : [];
    const people = { avoid: [...ties("avoid"), ...ties("refuse")], seek: [...ties("see"), ...ties("other")], ...(refuses.length && { refuses }), ...(whole && life.free && { free: true as const }) };
    start ??= c.now;
    served = {};
    if (!c.mine) return { pulls: [], known: {}, ...people, done: [...ended.keys()], ...(doing && { now: doing.aim }) };
    const wants: LifePull[] = [], known: Record<string, LifePull> = {};
    for (const who of household) if (c.home && !c.near.includes(who)) looked.set(who + "/" + c.room, c.now);
    const station = (zone: string) => c.stations.length ? c.stations.find(t => t === (zone === "kitchen" ? "table" : zone === "bedroom" ? "bed" : zone === "bathroom" ? "sink" : draw("desk") < .6 ? "desk" : "sofa")) ?? c.stations[0]! : undefined;
    const use = (thing: string, action: string, seconds: number, pull: LifePull, extra: Partial<SessionLength> = {}) => {
      const left = c.remaining(thing, action) ?? seconds, length = whole && c.due !== undefined ? Math.min(left, c.due - 45) : left;
      if (whole && length < 30) return;
      add({ verb: "use", params: { thing, action }, goal: aimGoal(pull.aim), drive: "duty", finish: true, requiresSec: length, life: pull,
        session: { action, durationSec: length, elapsedSec: 0, open: true, ...extra } });
    };
    const walk = (to: string, pull: LifePull) => { if (c.exits.includes(to)) add({ verb: "go", params: { to }, goal: aimGoal(pull.aim), drive: "duty", finish: false, life: pull }); };
    /** Beside somebody of this home. Where nobody is in sight, one room after the other, each only once in a while. */
    const join = (who: string, label: string, seconds: number, pull: LifePull) => {
      if (c.near.includes(who)) { const t = station(c.room); if (t) use(t, label, seconds, pull, { with: who }); }
      else if (pulls.seeks && c.home && household.has(who)) {
        const next = rooms.filter(r => c.exits.includes(r)).sort((x, y) => (looked.get(who + "/" + x) ?? -1) - (looked.get(who + "/" + y) ?? -1) || draw(pull.aim + x) - draw(pull.aim + y))[0];
        if (next && c.now - (looked.get(who + "/" + next) ?? -Infinity) > tempo.look) walk(next, pull);
      }
    };
    for (const a of life.aims) {
      const pull = pullOf(a, c);
      // At work only the worry that just came back can change the plan, never the same work once more.
      if (!pull || c.busy && (doing?.aim === a.id || mind?.aim !== a.id && !(mind?.who?.id && a.person?.id === mind.who.id))) continue;
      if (a.how === "work" && a.known && c.home) {
        known[a.known] = pull;
        if (c.offered?.(a.known)) met.add(a.known);
        // No tool or place for it is at hand in this home. Then it is done in the own way.
        if (!whole || met.has(a.known) || !inTheDay.has(a.known) || c.now - start < 90) continue;
      }
      const s = steps.get(a.id);
      if (whole && c.home && (a.how === "rest" || a.toward === "rest")) { known.rest = { ...pull, ...(a.seconds && { seconds: a.seconds }) }; continue; }
      if (a.how === "rest") {
        const tasks: [string, string][] = [["bed", "lie down"], ["sofa", "rest"]], here = tasks.find(([t, act]) => c.uses[t]?.includes(act));
        if (here) add({ verb: "use", params: { thing: here[0], action: here[1] }, goal: aimGoal(a.id), drive: "tiredness", finish: true, requiresSec: 300, life: pull,
          session: { action: here[1], durationSec: Math.round(200 + 320 * draw("rest/" + a.id)), elapsedSec: 0 } });
        else if (!c.home) { if (c.stations[0]) use(c.stations[0], "sit down for a while", Math.round(120 + 200 * draw("rest/" + a.id)), pull); }
        else walk(draw("bed") < .5 ? "bedroom" : "living room", pull);
      } else if (a.toward === "company") {
        const who = [...household].sort((x, y) => draw(a.id + x) - draw(a.id + y))[0], name = who && p.names?.[who]?.split(" ")[0];
        if (name) join(who, "keep " + name + " company", Math.round(tempo.company(draw(a.id))), pull);
      } else if (a.toward === "quiet" && !c.near.length) {
        if (c.home && c.stations.length) use(c.stations[Math.floor(draw(a.id) * c.stations.length)]!, "sit quietly", Math.round(60 * (4 + 9 * draw(a.id + "/quiet"))), pull);
      } else if (a.how === "avoid" && a.person || a.how === "refuse" && a.person || a.toward === "quiet") {
        const who = a.person?.id;
        if ((who ? c.near.includes(who) : c.near.length) && c.home && !c.departing && c.now - (moved.get(a.id) ?? -Infinity) > tempo.away)
          walk(rooms.find(r => r !== c.room && ![...who ? [who] : household].some(x => !looked.has(x + "/" + r))) ?? rooms.find(r => r !== c.room)!, pull);
      } else if (s?.beside) {
        join(s.beside, s.label, length(s, a), pull);
      } else if (s) {
        if (s.phone && !c.phone || s.receiver && !c.near.length || s.post && c.home) continue;
        const zone = s.zone ?? (s.phone ? c.room : draw("place/" + a.id) < .5 ? "kitchen" : "living room"), t = station(zone);
        if (!c.home || zone === c.room) { if (t) use(t, s.label, length(s, a), pull); }
        else walk(zone, pull);
      }
      wants.push(pull);
    }
    // A plan with no act, or a worry, takes a moment of its own. What it is about stays private.
    const about = mind ?? openAims.find(a => a.how !== "keep" && !done(a, c.now) && (whole ? dueNow(a, c.minute) : urgency(a, p, c.minute)) !== undefined);
    if (about && c.home && !c.departing && c.stations.length) {
      const t = c.stations[Math.floor(draw("think at/" + about.id) * c.stations.length)]!, w = "weight" in about ? about : undefined;
      const pull: LifePull = { aim: about.id, want: w ? 2.4 : 2.9, ...(w && { worry: w.id, weight: w.weight }) };
      use(t, ponder(life, t), Math.round(35 + 70 * draw("think/" + about.id)), pull);
    }
    // A worry about somebody of this home: go and see.
    const dear = pulls.visits && mind?.who?.id, been = dear ? moved.get("seen " + dear) : undefined;
    const calm = 3 * tempo.worry(draw, 2), want = dear && c.weighed ? visitWant(mind!.weight, c.now - (unanswered.get(mind!.id) ?? c.now), c.now - (been ?? -Infinity), calm) : 3;
    if (dear && c.home && !c.departing && (c.weighed || !whole || been === undefined || c.now - been > calm) && !mind!.hidden && !life.aims.some(a => a.how === "avoid" && a.person?.id === dear))
      join(dear, "look in on " + (p.names?.[dear] ?? "them").split(" ")[0], Math.round(30 + 60 * draw("visit/" + mind!.id)), { aim: mind!.id, want, worry: mind!.id, weight: mind!.weight });
    if (duty && !c.home && !c.busy && !c.departing && !c.awaited && c.stations[0]) for (const { action, seconds } of duty.acts(c.now, c.phone))
      add({ verb: "use", params: { thing: c.stations[0], action }, goal: "post", drive: "duty", finish: true, requiresSec: seconds, session: { action, durationSec: seconds, elapsedSec: 0, open: true } });
    served = known;
    return { pulls: wants, known, ...people, done: [...ended.keys()], ...(mind && { mind: mind.id }), ...(doing && { now: doing.aim }) };
  }

  /** The same from the world as this person sees it. */
  const choices = (world: World, task: HomeTask | undefined, c: Omit<LifeContext, "mine" | "home" | "stations" | "remaining">, seats: readonly Seat[] | undefined, add: (o: Option) => void) => {
    const places = openPlaces(world, id, seats), guest = whole && places.home && world.placeOf(id)?.id !== home;
    const here = { ...c, ...places, weighed: world.changes.visits, ...(guest && { home: false, stations: [] }) }, mine = comes(c.now, task) || !c.busy, facts = options({ ...here, mine }, add);
    calling = undefined;
    if (!mine && !doing && world.changes.free && atEase(task)) {
      // What could I do now if I got up? Only an act that is really open to me may call.
      const could: Option[] = [], before = served;
      options({ ...here, mine: true, busy: false }, o => could.push(o));
      served = before;
      const talked = Math.max(world.of(id).said.at(-1)?.untilSec ?? -Infinity, world.of(id).heard.at(-1)?.untilSec ?? -Infinity) > c.now - 60;
      const visit = (o: Option) => here.weighed && !talked && o.life!.aim === mind?.id && !(beside && beside.who === mind.who?.id && beside.act === task?.action) && !!(o.session?.with || o.verb === "go") && getsUp(mind.weight, o.life!.want);
      calling = could.find(o => o.life && ((o.life.time ?? 0) > 0 || o.life.worry && life.aims.some(a => a.id === o.life!.aim) || visit(o)))?.life!.aim;
    }
    return facts;
  };

  /** A worry comes back while the hands or the head are free. It never knows what anybody else does. */
  function comes(now: number, task: HomeTask | undefined): boolean {
    start ??= now;
    if (!pulls.worries || !pulls.returns || !worries.length || now - start - mindAt < tempo.worry(draw, times) || task && (!QUIET.has(task.action) && !task.easy || now - task.startedSec < 60)) return false;
    const next = [...worries].sort((a, b) => b.weight - a.weight + .8 * ((worried.get(a.id) ?? 0) - (worried.get(b.id) ?? 0)) || draw(a.id) - draw(b.id))[0]!;
    mindAt = now - start;
    times++;
    mind = next;
    if (!unanswered.has(next.id)) unanswered.set(next.id, now);
    worried.set(next.id, (worried.get(next.id) ?? 0) + 1);
    return true;
  }
  function remember(o: Option, now: number, active: boolean) {
    if (whole && active && o.verb === "use") duty?.did(o.params.action ?? "", now);
    if (active && o.session?.with) beside = { who: o.session.with, act: o.session.action };
    // The day did it. I know that it is done for now.
    const mine = o.life ?? (whole && o.verb === "use" && !o.speech && (o.goal === "rest" || once.has(o.goal)) ? served[o.goal] : undefined);
    if (!mine) return;
    if (o.verb === "go") { moved.set(mine.aim, now); return; }
    if (!active) return;
    if (o.session?.with) {
      moved.set("seen " + o.session.with, now);
      for (const w of worries) if (w.who?.id === o.session.with) unanswered.delete(w.id);
    }
    if (mine.aim === mind?.id) { mind = undefined; mindAt = now - (start ?? now); }
    doing = { aim: mine.aim, since: now, length: o.session?.durationSec ?? 0, ...(o.session?.with && { with: o.session.with }) };
  }
  /** Somebody I do this with has gone. I see it, so I stop. */
  const left = (task: HomeTask | undefined, near: readonly string[]) => {
    const other = task?.open ? doing?.with : undefined;
    return other !== undefined && !near.includes(other);
  };
  /** What I say that I am doing. Only a piece of my own work is news. Where somebody else matters, where I hide it or only think, I say nothing of it. */
  const told = new Map(life.aims.flatMap(a => { const s = steps.get(a.id); return s && a.how === "work" && !a.person && !a.hidden ? [[s.label, inOwnVoice(s.label)] as const] : []; }));
  return { options, clock:sections({post:duty?.clock,life:checkpoint({resting,pieces,met,spent,ended,looked,moved,worried,unanswered,worries},()=>({start,doing,mind,mindAt,times,calling,beside}),state=>{({start,doing,mind,mindAt,times,calling,beside}=state);})}), choices, comes, remember, left, calls: () => calling, tells: (act: string) => told.get(act), stands: duty?.stands };
}

/** What a private life adds to an option. True when nothing else may add to it. */
export function lifeScore(f: PersonalFacts, o: Option, add: (fact: string, value: number) => void): boolean {
  const l = f.life;
  if (!l) return false;
  if (o.goal === "post") add("things to see to at my post", 1.2);
  if (l.refuses?.includes(o.goal) && !o.speech) add("I do not want to", -8);
  if (l.free && !o.speech && !o.life && (o.drive === "curiosity" || o.drive === "company" || o.goal === "rest")) add("nothing planned", 1);
  // What presses and can be done now stays on the mind beside a light act, with the weight that the record gives it.
  if (f.leisure?.had && !o.life && !o.speech && isLight(o)) {
    const on = l.pulls.filter(a => f.legal.some(x => x.life?.aim === a.aim)).map(a => ({ aim: a.aim, weight: Math.max(0, a.time ?? 0) + (a.worry ? pulls.gravity * (a.weight ?? 1) : 0) })).sort((a, b) => b.weight - a.weight)[0];
    if (on?.weight) add(on.aim + " is on my mind", -on.weight);
  }
  const pull = o.life;
  if (pull) {
    add(pull.aim, pull.want);
    if (pull.time) add("time of " + pull.aim, pull.time);
    if (pull.worry) add(pull.worry, pulls.gravity * (pull.weight ?? 1));
    if (o.verb === "go") add("effort", -.4);
    if (f.intention && f.intention.until > f.now && f.intention.goal === o.goal) add("intention", 2 + f.persona.diligence);
    if (f.due && o.requiresSec && f.due.seconds < o.requiresSec) add("not enough time", -6);
    if (f.departing) add("time to leave", -8);
    if (f.busy) add("attention on my work", -1.2 * f.persona.diligence);
    if (f.needs.hunger > .6) add("hunger", -3 * (f.needs.hunger - .6));
    if (f.refused?.length && o.verb === "use" && f.recent.some(r => !r.ok && r.goal === o.goal)) add("it did not work", -4);
    return true;
  }
  // With plans of my own, habits of the trade and things that lie around matter less.
  if (l.pulls.length && o.motive && o.motive !== "personal goal" && (o.motive === f.role || o.motive === "my equipment")) add("other plans", -pulls.role);
  const known = l.known[o.goal];
  if (known && !o.speech) {
    add(known.aim, 1.4 + .25 * (known.want - 4));
    if (known.time) add("time of " + known.aim, known.time);
    if (known.worry) add(known.worry, .4 * (known.weight ?? 1));
  }
  nearScore(f, o, add);
  return false;
}
/** Whom I keep away from and whom I want to see, in everything that I say first. */
export function nearScore({ life }: PersonalFacts, { speech: s }: Option, add: (fact: string, value: number) => void) {
  if (!life || !s || s.source) return;
  if (life.avoid.includes(s.listener)) add("keep away", -7);
  if (life.seek.includes(s.listener)) add("somebody I want to see", 1);
}
