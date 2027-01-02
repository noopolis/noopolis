import { checkpoint, sections } from "./personal-checkpoint.ts";
// The seam between one person's talk and the world: own facts in, legal options out.
// Every fact names its source. Nothing here reads another person's needs, plans or memory.
import { activity } from "./personal-activities.ts";
import { mannerOf, relationTo } from "./personal-expression.ts";
import { gestureTargets } from "./society-gesture.ts";
import { visibleActivity } from "./personal-subjects.ts";
import { waysFor } from "./personal-talk-lines.ts";
import { hashedNear, ownClauses } from "./personal-talk-near.ts";
import { lightAct, lookUps, quietWords, suitsHour } from "./personal-talk-more.ts";
import { onceMemory } from "./personal-talk-once.ts";
import { plainAct, spokenHour, spokenPlace } from "./personal-talk-spoken.ts";
import { fillSlots, talkRelation, writtenOf } from "./personal-talk-fit.ts";
import { nearness, voiceForms, voiceReader, voiceSubjects, type VoiceSheet } from "./personal-talk-voice.ts";
import { talkMemory, TALK_DEFAULT, type Candidate, type Commitment, type HeardTalk, type TalkFact, type TalkOther, type TalkSelf } from "./personal-talk.ts";
import type { MomentInfo } from "./personal-moment-words.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { World } from "./society-world.ts";
import type { Drive, Needs, Option, Speech, SpeechAct, TalkConfig, TalkSubject, Topic } from "./personal-types.ts";
import type { TalkRule } from "./society-rules.ts";

const QUIET = /^(?:drink|pour cup|wash hands|wash face|brush teeth|take shower|look outside|get snack|rest|lie down|nod|make \w+)$/;
const KNOWN: [RegExp, string][] = [[/\b(?:draw|sketch)/i, "drawing"], [/\bread\b/i, "read"], [/\b(?:cook|bake)\b/i, "meal"], [/\b(?:sew|hem)\b/i, "sewing"],
  [/\bwrite\b/i, "writing"], [/cardboard/i, "cut"], [/\b(?:play|practice)\b/i, "music"], [/laptop|proofread/i, "laptop"]];
const ACT: Record<Candidate["move"], SpeechAct> = { tell: "tell", ask: "ask", offer: "ask", together: "ask", tease: "tell", answer: "answer", accept: "answer", decline: "answer", ack: "answer" };
const clock = (minute: number) => String(Math.floor(minute / 60) % 24).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");
const first = (name: string) => name.split(" ")[0] ?? name;

export interface TalkContext {
  world: World;
  minute: number;
  needs: Needs;
  persona: { sociability: number; openness: number; habit: string };
  thirst: number;
  busy: boolean;
  near: readonly { id: string; warmth: number; familiar: boolean }[];
  destination?: string | undefined;
  dueSec?: number | undefined;
  ingredient: (taskId?: string) => string | undefined;
  handle: (who: string) => string;
  rooms: readonly string[];
  /** How this person names a piece of own work. Nothing for an act that is no news. */
  tells?: ((act: string) => string | undefined) | undefined;
}

/** `life` are this person's own worries and thoughts from the life record (see personal-talk-life.ts).
 * `voices` are the checked voice sheets of this world: the own one gives the words, all of them make heard lines readable. */
export function talkWorld(spec: AgentMindSpec, config: TalkConfig = TALK_DEFAULT, draw: (tag: string) => number = () => .5, life?: readonly TalkSubject[], voices: readonly VoiceSheet[] = []) {
  const { id } = spec, reader = voiceReader(voices), subjects = life ?? config.subjects?.[id];
  const sheet = voices.find(v => v.person === id), spoken = sheet && { subjects: voiceSubjects(sheet), own: voiceForms(sheet), back: sheet.moves.ask_back };
  // The rules of the world, as the last step saw them. "An answer answers" reads the written parts of the sheets; without it they lie unread.
  let rules: readonly TalkRule[] = [], moment: TalkContext | undefined, at = 0;
  // With written chains in my sheet only written lines speak.
  const fits = () => rules.includes("an answer answers"), strict = () => fits() && !!sheet?.chains, relation = (other: string) => fits() ? talkRelation(relationTo(spec, other), spec.ties?.find(t => t.other === other)?.type) : relationTo(spec, other), later = new Set(sheet?.subjects.flatMap(s => Object.values(s.later ?? {}).flat())), knowers = new Map(sheet?.subjects.flatMap(s => Object.values(s.first ?? {}).flat().map(l => [l, s.knows] as const)));
  /** What I can tell of this moment, for the cause of an opening: my own visible act, theirs as I see it, whether they know the matter, a return, my plan, the hour. */
  const written = sheet && writtenOf(sheet, (to, line) => ({ mine: task && !task.open ? task.action : undefined, theirs: moment && visibleActivity(moment.world, id, to.id)?.action, knows: later.has(line) || !!knowers.get(line)?.includes(to.id),
    back: !!to.returned || place.away >= 300 && at - place.since < 120, leaving: moment?.dueSec !== undefined && moment.dueSec > 0 && moment.dueSec < 600, minute: moment?.minute ?? 0 }));
  const memory = talkMemory(config, hashedNear(), (text, asked) => reader.read(text, asked, fits()), (from, own, reply) => fits() ? written?.next(from, own, reply)?.way : undefined);
  const clauses = ownClauses(spec.goal, [first(spec.name)]), kinds = clauses.map(c => KNOWN.find(([re]) => re.test(c.words))?.[1]);
  const playful = /funny|lively|playful|cheerful|witty|energetic/i.test(spec.traits?.join(" ") ?? "");
  const seen = new Map<string, { first: number; last: number; gap: number }>(), greeted = new Map<string, number>();
  let menu = new Map<string, Candidate>(), task: { taskId: string; action: string; end: number; said: string | undefined; open: boolean } | undefined;
  let finished: TalkFact | undefined, ate: number | undefined, drink: { item: string; at: number } | undefined, food: TalkFact | undefined;
  /** Under "an answer answers" a drink is ready only while it stands hot in the home where I am. A brew that I made elsewhere, or earlier, is no offer here. */
  const stands = (world: World, item: string) => { const here = world.placeOf(id)?.id; return !fits() || !!here && !!world.homeProps.kettleNote(here, world.homeMinute()) && world.homeProps.drink(here) === item; };
  let place: { id?: string; since: number; from?: string; away: number } = { since: 0, away: 0 };
  const meeting = onceMemory(), looking = lookUps(draw);
  // "More to say" is for written chains: a new occasion and a quiet moment have only written words.
  const more = () => strict() && rules.includes("more to say"), light = () => rules.includes("talk in light acts") && lightAct(moment?.world.activeTasks.get(id));

  /** Called every step with the people in sight, so an absence is my own observation. */
  function see(now: number, where: string | undefined, visible: readonly string[], talk: readonly TalkRule[] = rules, work?: () => readonly { agent: string; taskId: string }[]) {
    rules = talk; at = now;
    if (work && rules.includes("talk in light acts")) { const acts = new Map(work().map(e => [e.agent, e.taskId])); looking.notice(now, visible, who => acts.get(who)); }
    if (where !== place.id) place = { ...(where && { id: where }), since: now, ...(place.id && { from: place.id }), away: now - place.since };
    for (const who of visible) {
      const e = seen.get(who);
      if (!e || now - e.last >= 90) seen.set(who, { first: now, last: now, gap: e ? now - e.last : 0 });
      else e.last = now;
    }
  }
  function facts(c: TalkContext, now: number): TalkFact[] {
    const { world } = c, out: TalkFact[] = [], active = world.activeTasks.get(id), spokenForms = world.changes.talk.includes("spoken forms");
    const said = active && (active.open && world.changes.free ? c.tells?.(active.action) : active.action);
    // The name of an aim is no word for "I'm ...". Then I can still say that I am halfway, or done.
    const named = (work: string | undefined, open: boolean | undefined) => work && (!spokenForms || !open || plainAct(work)) ? { action: work } : {};
    if (task && task.taskId !== active?.taskId) {
      if (now >= task.end - 2 && task.said && !QUIET.test(task.action) && task.action !== "eat") {
        finished = { id: "done/" + task.action + (more() ? "/" + task.taskId : ""), kind: "done", source: "done", at: task.end, proof: "my own finished " + task.action, ...named(task.said, task.open) };
        const item = task.action === "cook" ? c.ingredient(task.taskId) : undefined;
        if (item) food = { id: "made/" + task.taskId, kind: "made.food", source: "done", at: task.end, proof: "I cooked it myself", item };
      }
      if (task.action === "eat" || task.action === "get snack") ate = Math.min(now, task.end);
    }
    task = active && { taskId: active.taskId, action: active.action, end: active.startedSec + active.durationSec, said, open: !!active.open };
    if (active && said && !QUIET.test(active.action)) {
      const item = active.action === "cook" ? c.ingredient(active.taskId) : undefined, kind = activity(active.action, c.persona.habit)?.[0];
      out.push({ id: "doing/" + active.action, kind: "doing", source: "done", at: active.startedSec, proof: "my current task", ...named(said, active.open),
        progress: Math.min(1, (now - active.startedSec + (active.elapsedSec ?? 0)) / Math.max(1, active.durationSec + (active.elapsedSec ?? 0))), ...(item && { item }), ...(kind && { activity: kind }) });
    }
    if (finished && now - finished.at < 600) out.push(finished);
    // What I made stands in my own kitchen. Away from home it is nothing to offer.
    const home = world.placeOf(id)?.id === spec.home;
    if (home && food && now - food.at < 1800) out.push(food);
    if (home && drink && now >= drink.at && now - drink.at < 1800 && stands(world, drink.item)) out.push({ id: "made/" + drink.item + "/" + drink.at, kind: "made.drink", source: "done", at: drink.at, proof: "I made it myself", item: drink.item });
    if (ate !== undefined) out.push({ id: "ate/" + ate, kind: "ate", source: "done", at: ate, proof: "my own meal" });
    if (c.destination && c.dueSec !== undefined && c.dueSec > 0) {
      // Nobody says "at 09:29". With a voice the hour is said to five minutes.
      const due = c.minute + Math.round(c.dueSec / 60), time = clock(world.changes.talk.includes("voice sheet") ? Math.round(due / 5) * 5 : due);
      const plan = { id: "plan/" + c.destination, kind: "plan", source: "planned", at: now, proof: "my own day plan", dueSec: c.dueSec } as const;
      if (!spokenForms) out.push({ ...plan, place: c.destination, time });
      else {
        const where = spokenPlace([...world.places.values()].find(p => p.name === c.destination), spec.home);
        if (where) out.push({ ...plan, ...where, time: spokenHour(due) });
      }
    }
    if (c.needs.hunger > .5) out.push({ id: "hungry/" + (ate ?? 0), kind: "hungry", source: "needed", at: now, proof: "my body", level: c.needs.hunger });
    // Being tired is one piece of news a day, not a new one every two hours.
    if (c.needs.tiredness > .65) out.push({ id: world.changes.talk.includes("day memory") ? "tired" : "tired/" + Math.floor(now / 7200), kind: "tired", source: "needed", at: now, proof: "my body", level: c.needs.tiredness });
    if (c.thirst > .55) out.push({ id: "thirsty/" + Math.floor(now / 3600), kind: "thirsty", source: "needed", at: now, proof: "my body", level: c.thirst });
    const beverage = /^(?:mate|coffee|tea)$/.test(c.persona.habit) ? c.persona.habit : undefined;
    if (home && beverage && !drink && !c.busy && c.rooms.includes("kitchen")) out.push({ id: "could/" + beverage + "/" + Math.floor(now / 3600), kind: "couldMake", source: "needed", at: now,
      proof: "my usual drink, not made yet", item: beverage, level: Math.max(c.thirst, c.needs.comfort * .6) });
    if (home && place.from && now - place.since < 40 && place.away >= 300) out.push({ id: "back/" + place.since, kind: "back", source: "done", at: place.since, proof: "I just came home" });
    return out;
  }
  function people(c: TalkContext, now: number): TalkOther[] {
    return c.near.filter(o => o.familiar).map(o => {
      const work = visibleActivity(c.world, id, o.id), kind = work && activity(work.action, "")?.[0], met = seen.get(o.id);
      return { id: o.id, name: first(c.world.nameOf(o.id)), relation: relation(o.id), warmth: o.warmth,
        // Under "an answer answers" an aim is no work that I can see: nobody asks "nearly done?" of somebody who sits there.
        ...(work && !work.easy && !(fits() && c.world.activeTasks.get(o.id)?.open) && { seen: { action: work.action, taskId: work.taskId, ...(kind && { activity: kind }) } }),
        // They were away, I stayed. Only then is "you're back" something I saw.
        ...(met && met.gap >= 600 && now - met.first < 40 && now - place.since > met.gap && { returned: true }) };
    });
  }
  function option(c: Candidate, handle: string): Option {
    const topic: Topic = c.subject === "food" || c.subject === "drink" ? "food" : c.subject === "tired" ? "wellbeing" : "work";
    return { verb: "say", params: { to: handle }, goal: "talk/" + c.move, drive: "company", finish: true, talk: c.reasons,
      speech: { act: ACT[c.move], topic, listener: c.listener, fact: c.key, lines: c.lines, ...(c.replyTo && { source: c.replyTo }),
        expression: { talk: { line: c.family, sources: c.sources, ...(c.replyTo && { replyTo: c.replyTo }), ...(c.bridge && { newSubject: true }) } } } };
  }
  /** Rule "more to say". A quiet moment at home, from my own facts: I am in a home and did not just come in, I do not leave soon, my head is free, and the other did not just come back.
   * How I am in it: at rest (time of my own, the television, or nothing in my hands), after a meal, and whether a thing with an hour still waits for me. */
  const quiet = (o: TalkOther, since: number, unworn: (lines: readonly string[]) => string[]) => {
    const c = moment, calm = !!c && !!written && c.world.places.get(place.id ?? "")?.kind === "home" && at - place.since >= 120 && !(c.dueSec !== undefined && c.dueSec < 600) && (!c.busy || light()) && !o.returned;
    const mine = c?.world.activeTasks.get(id), ease = { sociability: c?.persona.sociability ?? .5, rest: !mine || !!mine.easy || /^(?:watch|rest|lie down|look out)/.test(mine.action), fed: ate !== undefined && at - ate < 1800, duty: c?.dueSec !== undefined && c.dueSec < 7200 };
    return calm ? quietWords(unworn(written.chain(o.id, "home_talk").filter(l => suitsHour(l, c.minute))), since, ease) : [];
  };
  /** Everything this person could say now, and a nod where a nod would be seen. */
  function options(c: TalkContext, now: number, pending: HeardTalk | undefined, add: (o: Option) => void) {
    nature = c.persona.sociability; moment = c;
    const rules = c.world.changes.talk, sheetOnly = rules.includes("voice sheet"), mine = sheetOnly ? spoken?.subjects : rules.includes("life subjects") ? subjects : undefined;
    const self: TalkSelf = { now, manner: mannerOf(spec), voice: id, playful, sociability: c.persona.sociability, openness: c.persona.openness, company: c.needs.company, hunger: c.needs.hunger,
      tiredness: c.needs.tiredness, thirst: c.thirst, habit: c.persona.habit, busy: c.busy && !light(), ...(light() && { light: true }), ...(more() && { occasions: true, quiet }), facts: facts(c, now), clauses, kinds, ...(mine && { subjects: mine }), ...(sheetOnly && { sheetOnly, own: spoken?.own, back: spoken?.back }), ...(rules.includes("day memory") && { day: true }), ...(rules.includes("spoken forms") && { spoken: true }), ...(rules.includes("an answer answers") && { fits: true, written, ...(strict() && { strict: true }) }), taste: line => 2 * draw("talk/" + line) - 1 };
    if (pending && fits() && reader.read(pending.text, undefined, true)?.family.id === "hello") greeted.set(pending.from, now);
    const found = memory.propose(self, people(c, now), pending).sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1));
    menu = new Map();
    const perListener = new Map<string, number>();
    for (const cand of found) {
      const n = perListener.get(cand.listener) ?? 0;
      if (n >= 6 && !cand.nod) continue;
      if (cand.nod) {
        const handle = c.handle(cand.listener);
        if (gestureTargets(c.world, id).includes(handle))
          add({ verb: "use", params: { thing: handle, action: "nod" }, goal: "talk/nod", drive: "company", finish: true, target: cand.listener, talk: cand.reasons });
        continue;
      }
      perListener.set(cand.listener, n + 1);
      menu.set(cand.listener + "|" + cand.key, cand);
      add(option(cand, c.handle(cand.listener)));
    }
  }
  let clashed = -1, nature = .5;
  /** I began to speak, and the one I speak to began in the same moment. I may break off.
   * My own choice: my nature, who they are to me, and the chance of the moment. Nothing here knows what they choose.
   * `sociability`: my nature as it was when I chose the line. */
  function clash(world: World, now: number, sociability = nature) {
    const own = memory.lastOwn();
    if (!own || own.at === clashed || now - own.at > 2) return undefined;
    const name = world.nameOf(own.to);
    if (!world.speech.voices(id).some(v => v.speaker === name && Math.abs(v.started - own.at) <= 1)) return undefined;
    clashed = own.at;
    const point = (x: number) => Math.round(x * 1000) / 1000;
    const reasons = [{ fact: "we began to speak in the same moment", points: 0 }, { fact: "I let others speak first", points: point(1.6 * (1 - sociability)) },
      { fact: "I like to have my say", points: point(-1.6 * sociability) }, { fact: "the mood of the moment", points: point(1.2 * (2 * draw("clash/" + own.at) - 1)) },
      ...(relationTo(spec, own.to) === "parent" ? [{ fact: "my parent is speaking", points: .4 }] : [])];
    return { to: own.to, stop: reasons.reduce((sum, r) => sum + r.points, 0) > 0, reasons };
  }
  const goalsOf = (due: Commitment) => due.goal === "eat" ? ["eat", "meal"] : due.goal === "pour" ? ["pour", "sip"] : [due.goal];
  /** What I said yes to, or proposed, becomes a reason for my own next act. Words alone move nothing. */
  function follow(legal: Option[], now: number, room: string, rooms: readonly string[], home: boolean) {
    // With written chains a greeting, a goodbye or a request for a thing is said in written words or not at all.
    if (strict()) for (let i = legal.length - 1; i >= 0; i--) { const o = legal[i]!, s = o.speech; if (s && !o.talk && !s.lines?.length && (s.act === "greet" || s.act === "part" || s.act === "ask" && s.topic === "request")) legal.splice(i, 1); }
    // Under "an answer answers": while somebody waits for my answer, what I proposed waits that moment. I answer first and then go.
    if (fits() && legal.some(o => o.verb === "say" && o.talk?.some(r => r.fact === "asked a question"))) return;
    for (const due of memory.commitments(now)) {
      const goals = goalsOf(due), because = { fact: "talk: " + due.why + " (" + due.goal + (due.item ? " " + due.item : "") + ")", points: 5 };
      let found = false;
      for (const o of legal) if (goals.includes(o.goal) && o.verb !== "say" && o.verb !== "wait") { o.because = because; found = true; }
      const to = due.goal === "watch" ? "living room" : "kitchen";
      const drive: Drive = due.goal === "eat" ? "hunger" : due.goal === "watch" ? "curiosity" : "comfort";
      if (!found && home && room !== to && rooms.includes(to) && !legal.some(o => o.verb === "go" && o.params.to === to && o.because)) legal.push({ verb: "go", params: { to }, goal: goals[0]!, drive, finish: false, because });
    }
  }
  function applied(o: Option, said: string | undefined, now: number) {
    if (o.verb === "use" && o.params.action?.startsWith("make ") && o.goal === "drink") drink = { item: o.params.action.slice(5), at: now + (o.requiresSec ?? 75) };
    if (o.verb === "use" && o.because) for (const due of memory.commitments(now)) if (goalsOf(due).includes(o.goal)) memory.done(due);
    const cand = o.speech?.fact ? menu.get(o.speech.listener + "|" + o.speech.fact) : undefined;
    if (cand && said) memory.said(cand, said, now);
    else if (o.speech?.lines?.length && said && strict()) memory.spoke(o.speech.listener, said, now);
    if (o.speech?.topic === "hello") greeted.set(o.speech.listener, now);
    if (said && o.speech && rules.includes("once in a meeting")) meeting.said(o.speech.listener, said, now);
  }
  const saved = sections({ talk: memory.clock, once: meeting.clock, look: looking.clock, local: checkpoint({seen,greeted},
    () => ({ate,place,drink,food,finished,task,clashed,nature}),
    state => {
      ({ate,place,drink,food,finished,task,clashed,nature} = state);
      if (task) task.taskId = "before/" + task.taskId;
    }) });
  return { see, clock: saved, options, follow, applied, clash, memory, sheet,
    /** Rule "talk in light acts": in an act that leaves my head free, somebody near me started or ended something or came in a moment ago. */
    looksUp: (work: Parameters<typeof lightAct>[0], now: number) => rules.includes("talk in light acts") && lightAct(work) && looking.looks(now), hears: (text: string) => !!reader.read(text, undefined, fits()) || reader.greets(text) || reader.thanks(text),
    greets: reader.greets, thanks: reader.thanks,
    /** Under "an answer answers": does this heard line put a request off? A written "not now" of any sheet, or the plain "Not right now.". For the one who keeps a want. */
    postpones: (text: string) => fits() && reader.postpones(text),
    /** The thing that a heard written request asks me for. */
    asksFor: (text: string) => fits() ? reader.asksFor(text) : undefined,
    /** With written chains: my own written words for a greeting, a goodbye, a request for a thing, and for my answer to such a request. `heard`: the line that I answer. */
    worded: (s: Speech, heard: string): Speech => {
      if (!fits() || !written) return s;
      const to = s.listener, home = place.id === spec.home, morning = at / 60 % 1440 >= 300 && at / 60 % 1440 < 720, why = s.expression?.reason;
      const way = s.act === "offer" ? "gives" : why === "seenKitchen" ? "place" : why === "missing" ? "none" : why ? "using" : undefined, mine = way && s.topic === "request" && heard ? written.replies(to, heard)?.[way] : undefined;
      const lines = mine ? [fillSlots(mine, { room: "kitchen" })] : !strict() ? [] : s.act === "greet" ? home && !morning ? [] : written.chain(to, home ? "morning" : "hello") : s.act === "part" ? written.chain(to, home ? "bye" : "part")
        : s.act === "ask" && s.topic === "request" ? written.chain(to, "ask_thing", s.fact) : [];
      return lines.length ? { ...s, lines } : s;
    },
    /** Rule 55, the moments at a till and at a visit. The life builder says when a moment exists; my sheet gives the lines that I may say in it. Undefined: I have no line, and only nod.
     * `as`: my part in the moment (seller, customer, host, guest). The set is "waiting" when somebody waits, else how I pay, with or without a price, or how near the other is. */
    momentLines: (move: string, listener: string, info: MomentInfo) => {
      const sets = sheet?.moments?.[move + "/" + info.as], near = nearness(relation(listener)), once = rules.includes("once in a meeting") && /greet|thanks|bye|\.yes$/.test(move);
      // The sets that fit, the best first.
      const order = !sets ? [] : [info.waiting ? sets.waiting : undefined, ...(move === "till.pay" ? [sets[info.method ?? "cash"]] : move === "till.total" ? [sets[info.price ? "price" : "no price"]]
        : sets.any ? [sets.any] : [sets[near], ...(near === "close" ? [sets.known, sets.stranger] : near === "known" ? [sets.stranger] : [])])].filter(set => !!set);
      // Under "once in a meeting" a line that I may not say now gives way to the next set, and with no line left I only nod.
      // Only where a nod can stand for the word: a greeting, thanks, a goodbye, a yes. The price, paying, a question and a no are never closed.
      for (const set of once ? order : order.slice(0, 1)) {
        const lines = set.map(l => fillSlots(l, { item: info.item, price: info.price, drink: info.drink })).filter(l => !l.includes("{") && (!once || meeting.allows(listener, l, at, info.since, move.includes("greet"))));
        if (lines.length) return lines;
      }
      return undefined;
    },
    /** The move of a heard line at a till or at a visit. In a home a line is read as a word of a visit first. The moment shows me each line that I heard there to its end. */
    momentOf: (text: string, from?: string) => { if (from && rules.includes("once in a meeting")) meeting.hears(from, text, at); const all = reader.moments(text), home = place.id === spec.home || moment?.world.places.get(place.id ?? "")?.kind === "home"; return all.find(m => m.startsWith(home ? "visit." : "till.")) ?? all[0]; },
    /** My own words for a greeting or for thanks, when my sheet has some for this listener. */
    wording: (move: "greet" | "thank", listener: string) => { const lines = waysFor(sheet?.moves[move], nearness(relation(listener))); return lines.length ? { lines } : {}; },
    heardHello: (from: string, now: number) => { greeted.set(from, now); },
    /** A greeting is for a first meeting of the day or a real return. */
    mayGreet: (who: string, now: number) => now - (greeted.get(who) ?? -Infinity) > 14400 };
}
export type TalkWorld = ReturnType<typeof talkWorld>;
