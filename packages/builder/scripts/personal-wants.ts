// What a person said aloud that they want stays open: until the act, or until they do without.
import { packageLabel } from "@noopolis/model";
import { checkpoint } from "./personal-checkpoint.ts";
import { loanLabel } from "./personal-loans.ts";
import type { Option, PersonalFacts, Persona } from "./personal-types.ts";
import type { World } from "./society-world.ts";

/** Seconds: when the same person may be asked again, when the want may come back after doing without, and how long an answer deserves before the next person. */
const AGAIN = 7200, REST = 10800, NEXT = 20;
/** An asker who still has nothing in hand after this time was not served. */
const UNSERVED = 12, HELPS = 90;
/** What the act is done with. */
const TOOL: Record<string, string> = { cut: "scissors", drawing: "pencils" };
const ROOMS = ["kitchen", "living room", "bedroom"];
/** What nobody puts off because they said that they leave. */
const BEFORE_LEAVING = new Set(["sip", "wash", "toilet", "dress", "unpack"]);

interface Wanted { thing: string; goal: string; since: number; until: number; looked: string[]; tried: string[]; named?: string; waits?: number }
interface Around { now: number; room: string; home: boolean; exits: readonly string[]; missing?: string | undefined; near: boolean; busy: boolean; departing: boolean; legal: readonly Option[]; add: (o: Option) => void;
  world: World; inEarshot: PersonalFacts["inEarshot"]; handle: (who: string) => string; canGive: (item: string, to: string) => boolean }
type Heard = ReturnType<World["of"]>["heard"][number];
/** The words that put a request off. A written line of a voice sheet knows this better than any word in it. */
export const postponed = (text: string) => /\bnot (?:now|right now|just yet|yet|today)\b|\b(?:later|next time|some other (?:day|time))\b|^(?:no|sorry, i can['’]t)[.!]*$/i.test(text.trim());
const named = (text: string) => ROOMS.find(r => text.toLowerCase().includes(r));

/** One person's own open wants. Only own words, own hands, own rooms and words that reached this person are kept here. */
export function openWants(id: string, p: Persona, draw: (name: string) => number) {
  const asked = new Map<string, number>(), rested = new Map<string, number>(), found = new Map<string, string>();
  let last: Around | undefined, want: Wanted | undefined, lastAsk = -Infinity, askedOf = "", readTo = -Infinity;
  let leaving: { at: number; goal: string; ready: number } | undefined;
  let due: PersonalFacts["due"], help: { thing: string; who: string; at: number } | undefined;
  function close(now: number) { if (want) rested.set(want.thing, now); want = undefined; }
  function update(now: number, next: PersonalFacts["due"], heard: readonly Heard[], postpones: (text: string) => boolean = postponed) {
    due = next;
    if (want?.waits !== undefined && now >= want.waits) delete want.waits;
    const told = want && now - lastAsk < 60 ? heard.find(l => l.called && l.band === "clear" && l.untilSec !== undefined && l.untilSec > readTo && l.untilSec >= lastAsk && l.untilSec <= now && !!l.speaker && last?.world.who(l.speaker) === askedOf) : undefined;
    if (want && told) {
      readTo = told.untilSec!;
      const room = named(told.text);
      // A room in the reply says where to look, also in a room that I left without it.
      if (room) { want.named = room; want.looked = want.looked.filter(r => r !== room); }
      // "Not now" is no to the act, not to the thing: the want waits a while of its own, then I may ask the same person again.
      else if (postpones(told.text)) {
        want.waits = now + 600 + 1200 * draw("later/" + Math.floor(now / 600));
        want.until = want.waits + 2400;
        asked.delete(want.thing + "/" + askedOf);
      }
    }
    if (want && now > want.until) close(now);
    if (leaving && (due?.goal !== leaving.goal || now - leaving.at > 900)) leaving = undefined;
    if (help && now - help.at > HELPS) help = undefined;
  }
  function did(o: Option, now: number) {
    const thing = o.verb === "use" ? TOOL[o.goal] : undefined;
    // I used it here and it is not mine to carry: next time I know where it lies, and need not ask.
    if (thing && last?.home && !last.world.of(id).items.some(i => loanLabel(i.label) === thing)) found.set(thing, last.room);
    if (want && o.verb === "use" && o.goal === want.goal) close(now);
    if (o.verb === "hand" && o.target === help?.who) help = undefined;
    if (leaving?.goal === o.goal) leaving = undefined;
  }
  /** I heard what somebody else asked for, I hold it, and nobody gave it to them. */
  function helps({ world, now, handle, canGive, inEarshot, add }: Around) {
    if (!help || now - help.at < UNSERVED) return;
    const { thing, who } = help, asker = inEarshot.find(x => x.id === who), mine = world.of(id).items.find(i => i.kind !== "money" && loanLabel(i.label) === thing);
    if (!mine || !asker || world.of(who).items.some(i => loanLabel(i.label) === thing) || world.offers.some(o => o.to === who) || !canGive(packageLabel(mine), who)) return;
    add({ verb: "hand", params: { item: packageLabel(mine), to: handle(who) }, goal: "give", drive: "duty", finish: true, basis: "request", target: who, why: [["they asked for what I hold", 8 * asker.warmth - 6]] });
  }
  const clock = checkpoint({ asked, rested, found }, () => ({ want, lastAsk, askedOf, readTo, leaving, help }), state => { ({ want, lastAsk, askedOf, readTo, leaving, help } = state); });
  return {
    clock, update,
    wants: (goal: string) => want?.goal === goal,
    /** Each person once, one after the other, and nobody while the person does without. */
    mayAsk: (thing: string, who: string, now: number) => !want?.waits && !found.has(thing) && now - (asked.get(thing + "/" + who) ?? -Infinity) > AGAIN && now - lastAsk > NEXT
      && now - (rested.get(thing) ?? -Infinity) > REST,
    /** "I'm off in a bit" is a promise to oneself: the trip is open from a moment of one's own on. */
    ready: (now: number) => !!leaving && now >= leaving.ready,
    overhears(thing: string | undefined, who: string | undefined, at: number) { if (thing && who) help = { thing, who, at }; },
    options(a: Around) {
      last = a;
      helps(a);
      if (want?.waits) return;
      const place = a.home && a.missing && found.get(a.missing);
      if (a.missing && place === a.room && !a.near) found.delete(a.missing);
      else if (place && place !== a.room && !a.busy && !a.departing && a.exits.includes(place) && !a.legal.some(o => o.goal === "tools" && o.params.to === place))
        a.add({ verb: "go", params: { to: place }, goal: "tools", drive: "duty", finish: false, motive: "the " + a.missing + " were there last time" });
      if (!want || a.busy || a.departing || !a.home) return;
      const { goal, thing, looked, tried } = want, held = a.missing !== thing;
      if (a.near) return;
      const go = (to: string, why: Omit<Option, "verb" | "params" | "drive" | "finish">) => a.add({ verb: "go", params: { to }, drive: "duty", finish: false, ...why });
      if (held) {
        // The thing is in my hand and there is no place for the act here: a room where I have not tried yet.
        if (!tried.includes(a.room)) tried.push(a.room);
        const to = ROOMS.find(r => !tried.includes(r) && a.exits.includes(r));
        if (to && !a.legal.some(o => o.goal === goal)) go(to, { goal, motive: "a place to " + (goal === "cut" ? "cut" : "draw") });
        return;
      }
      if (!looked.includes(a.room)) looked.push(a.room);
      for (const to of ROOMS) if (!looked.includes(to) && a.exits.includes(to) && !a.legal.some(o => o.verb === "go" && o.goal === "tools" && o.params.to === to))
        go(to, { goal: "tools", motive: want.named === to ? "they said it is there" : "look for the " + thing });
    },
    facts(now: number, missing: string | undefined): PersonalFacts["want"] {
      if (!want && !leaving) return undefined;
      return { ...(want && { thing: want.thing, goal: want.goal, held: missing !== want.thing, since: want.since, worth: 7 + 3 * p.diligence, ...(want.named && { named: want.named }), ...(want.waits && { waits: true }) }),
        ...(leaving && { leaving: now - leaving.at }) };
    },
    remember(o: Option, now: number) {
      const s = o.speech;
      if (!s) return did(o, now);
      if (s.act === "ask" && s.topic === "request" && s.fact) {
        asked.set(s.fact + "/" + s.listener, now);
        lastAsk = now;
        askedOf = s.listener;
        const goal = s.expression?.reason === "draw" ? "drawing" : s.expression?.reason;
        if (want?.thing !== s.fact && (goal === "drawing" || goal === "cut"))
          want = { thing: s.fact, goal, since: now, until: now + 2400 + 2400 * p.diligence, looked: [], tried: [] };
      }
      if (s.expression?.talk?.line === "plan.soon" && due && leaving?.goal !== due.goal)
        leaving = { at: now, goal: due.goal, ready: now + 40 + 100 * draw("leave/" + due.goal) };
    },
  };
}

/** What I said I want weighs more than a chore nobody heard of. Hunger, a call or a trip can still be stronger, then the want waits. */
export function wantScore(f: PersonalFacts, o: Option, add: (fact: string, points: number) => void) {
  const w = f.want;
  if (!w || o.speech) return;
  // Who was just given the thing says thanks first.
  // "Not now" holds for the act too. The want comes back later.
  if (w.waits) { if (o.goal === w.goal || o.goal === "tools") add("they said not now", -8); }
  else if (w.thing && w.worth && !f.legal.some(l => l.speech?.topic === "thanks")) {
    if (o.goal === w.goal) add("I asked for the " + w.thing + " for this", w.worth);
    // What somebody holds out to me is a gift, not a thing that lies around.
    if (o.goal === "tools" && !w.held && !(o.verb === "take" && f.legal.some(l => l.goal === "accept"))) add("I still want the " + w.thing, w.worth * (w.named && o.params.to === w.named ? .7 : .4));
  }
  if (w.leaving !== undefined && !f.busy && o.verb === "use" && (o.session?.open || (o.requiresSec ?? 0) > 40) && o.goal !== f.due?.goal && !BEFORE_LEAVING.has(o.goal))
    add("I said I am leaving", -6);
}
