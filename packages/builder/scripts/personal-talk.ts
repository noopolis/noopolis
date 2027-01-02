import { checkpoint, sections } from "./personal-checkpoint.ts";
// One person's talk: many candidate lines from that person's own typed facts, each scored alone.
// Nothing here sees the world or another mind. A longer exchange exists only because two people
// each choose again after they hear the other. Staying silent is always one of the choices.
import { family, parse, render, gerund, type Asks, type Family, type Parsed, type Slots } from "./personal-talk-lines.ts";
import { DAY, dayMemory } from "./personal-talk-day.ts";
import { concerns, fnv, shares, wordsFor, type Near } from "./personal-talk-near.ts";
import { fitReply, mayNod, PLAIN } from "./personal-talk-fit.ts";
import { fitSubjects, nearness } from "./personal-talk-voice.ts";
import type { Candidate, Commitment, FactKind, Fit, HeardTalk, Remembered, TalkFact, TalkOther, TalkSelf, TalkSource } from "./personal-talk-types.ts";
import type { Relation, TalkConfig } from "./personal-types.ts";
export type { TalkConfig } from "./personal-types.ts";
export type { Candidate, Commitment, FactKind, HeardTalk, Remembered, TalkFact, TalkOther, TalkReason, TalkSelf, TalkSource } from "./personal-talk-types.ts";

export const TALK_DEFAULT: TalkConfig = { sources: "all", novelty: "changed", fade: "supply", link: "vector" };
/** After this long a told thing may be told or asked again: morning news is not evening news. */
const STALE = 14400;

type Wrote = { at: number; asked: boolean };
const CLOSE: readonly Relation[] = ["partner", "parent", "child", "friend"];
const TEASES = ["draw", "read", "cook", "watch"];
const ASKS: Record<string, string> = { draw: "ask.draw", sketch: "ask.draw", read: "ask.read", cook: "ask.cook", watch: "ask.watch", "sew mask": "ask.sew", hem: "ask.sew" };

/** `chain`: is this heard line a written reply to my own last line to that person, and which one? Then it is read as that, whatever else the same words could be. */
export function talkMemory(config: TalkConfig, near: Near, read: (text: string, asked?: Asks) => Parsed | undefined = parse, chain?: (from: string, own: string, reply: string) => string | undefined) {
  const told = new Map<string, number>(), toldText = new Map<string, string[]>(), mine = new Map<string, { n: number; at: number }>();
  const heardFrom = new Map<string, Remembered[]>(), lastSaid = new Map<string, number>(), lastHeard = new Map<string, number>();
  const asked = new Map<string, { asks: Asks; at: number; subject: string }>(), recent: { text: string; at: number }[] = [];
  const goalTold = new Map<string, number>(), settled = new Map<string, number>(), noDrink = new Map<string, number>(), answered = new Map<string, number>();
  const day = dayMemory(), wrote = new Map<string, Wrote>();
  const understand = (h: HeardTalk): Parsed | undefined => {
    const way = chain?.(h.from, toldText.get(h.from)?.at(-1) ?? "", h.text), a = asked.get(h.from)?.asks;
    if (!way) return read(h.text, a);
    // A written yes or no to my offer is a yes or a no: what I said I would do follows from it.
    const typed = a !== "want" && a !== "join" ? undefined : way === "yes" ? a + ".yes" : way === "no" || way === "not_now" ? a + ".no" : undefined;
    return { family: family(typed ?? "own.reply"), slots: {}, bridge: false, askBack: false, chain: true };
  };
  let commitments: Commitment[] = [], lastOwn: { subject: string; to: string; at: number } | undefined;
  let undo: { copy: [string, unknown][][]; commitments: Commitment[]; lastOwn: typeof lastOwn; recent: number; wrote?: [string, Wrote][] } | undefined;
  const books: Map<string, unknown>[] = [told, toldText, mine, lastSaid, asked, goalTold, settled, answered, ...day.books];
  // My written replies have a part of their own in the saved memory: a memory that was saved before they existed has none, and then I wrote nothing.
  const kept = checkpoint({wrote}, () => ({}), () => {}), rewrite = (rows?: [string, Wrote][]) => { wrote.clear(); for (const [k, v] of rows ?? []) wrote.set(k, v); };
  // A line already interpreted before the scene keeps that reading, even if a later question could now give the same answer a different meaning.
  const reading = (h: HeardTalk) => (h.line.startsWith("before/") && heardFrom.get(h.from)?.find(r => r.line === h.line)?.parsed)
    || understand(h);
  function hear(h: HeardTalk, now: number): Parsed | undefined {
    const parsed = reading(h);
    const list = heardFrom.get(h.from) ?? [];
    if (!parsed || list.some(r => r.line === h.line)) return parsed;
    list.push({ parsed, at: h.at, line: h.line }); heardFrom.set(h.from, list.slice(-24)); lastHeard.set(h.from, h.at);
    const fam = parsed.family, mineAsked = asked.get(h.from);
    // My own proposal, accepted: what I said I would do is now mine to do.
    const proposed = (c: Commitment) => c.with === h.from && c.why === "my own proposal" && !!mineAsked && now - mineAsked.at < 60;
    if (fam.move === "accept") commitments = commitments.map(c => proposed(c) ? { ...c, at: now, why: "they said yes" } : c);
    if (fam.move === "decline") commitments = commitments.filter(c => !proposed(c) || c.goal === "drink");
    // What I now know about this listener: the matter is agreed, or they do not want my drink today.
    if (fam.move === "accept" && mineAsked && now - mineAsked.at < 60) settled.set(h.from + "|" + mineAsked.subject, now);
    if (fam.move === "decline" && mineAsked && now - mineAsked.at < 60 && mineAsked.subject === "drink") noDrink.set(h.from, now);
    if (fam.move === "decline" && mineAsked && now - mineAsked.at < 60) day.refused(h.from, mineAsked.subject, now);
    if (fam.move === "together" || fam.move === "offer") settled.set(h.from + "|asked/" + fam.subject, now);
    return parsed;
  }
  const toldKey = (to: string, c: Pick<Candidate, "family" | "subject" | "key" | "news">) => to + "|" + (config.novelty === "told" ? c.family + "/" + c.subject : c.news ?? c.key);
  function known(to: string, c: Candidate, now: number, stale = STALE) {
    if (config.novelty === "last") return false;
    if (now - (told.get(toldKey(to, c)) ?? -Infinity) < stale) return true;
    return config.novelty === "vector" && c.move !== "ack" && c.move !== "accept" && c.move !== "decline"
      && (toldText.get(to) ?? []).some(t => c.lines.some(l => near(t, l) >= .82));
  }
  const commit = (c: Commitment) => { commitments = [...commitments.filter(x => x.goal !== c.goal), c].slice(-2); };
  function said(c: Candidate, line: string, now: number) {
    // A line that I break off was never said: what I knew before it holds again.
    undo = { copy: books.map(m => [...m]), commitments, lastOwn, recent: recent.length, wrote: [...wrote] };
    told.set(toldKey(c.listener, c), now);
    toldText.set(c.listener, [...toldText.get(c.listener) ?? [], line].slice(-40));
    const key = c.listener + "|" + c.subject, count = mine.get(key);
    mine.set(key, { n: (count && now - count.at < 600 ? count.n : 0) + 1, at: now });
    lastSaid.set(c.listener, now); recent.push({ text: line, at: now }); day.said(line, c.listener, c.family, now);
    while (recent.length > 40) recent.shift();
    lastOwn = { subject: c.subject, to: c.listener, at: now };
    if (c.replyTo) answered.set(c.listener + "|" + c.subject, now);
    if (c.family === "own.willing" || c.family === "own.short" || c.family === "own.later") wrote.set(c.listener, { at: now, asked: line.endsWith("?") });
    const fam = family(c.family);
    if ((c.family === "goal" || c.family === "goal.now") && c.news?.startsWith("goal/")) goalTold.set(c.listener, Number(c.key.split("/").at(-1)));
    if (fam.asks) asked.set(c.listener, { asks: fam.asks, at: now, subject: c.subject });
    if (c.invites && (fam.move === "together" || fam.move === "offer")) commit({ goal: c.invites, with: c.listener, at: now, why: "my own proposal", ...(c.slots.item && { item: c.slots.item }) });
    if (fam.move === "accept") settled.set(c.listener + "|" + c.subject, now);
    if (fam.move === "accept" && c.invites) commit({ goal: c.invites === "drink" ? "pour" : c.invites, with: c.listener, at: now, why: "I said yes", ...(c.slots.item && { item: c.slots.item }) });
  }

  function propose(self: TalkSelf, others: readonly TalkOther[], pending?: HeardTalk): Candidate[] {
    const now = self.now, out: Candidate[] = [];
    const lately = recent.filter(r => now - r.at < 300).length;
    const has = (kind: FactKind) => self.facts.find(x => x.kind === kind);
    const allowed = (source: TalkSource) => config.sources === "all" || source === "needed" || config.sources === "near" && (source === "seen" || source === "done");
    function add(o: TalkOther, id: string, slots: Slots, key: string, sources: TalkSource[], reasons: [string, number][], more: { replyTo?: string; bridge?: boolean; askBack?: boolean; invites?: Family["invites"]; subject?: string; news?: string; lines?: string[] | undefined } = {}) {
      if (!sources.every(allowed)) return;
      const fam = family(id), topic = more.subject ?? fam.subject;
      if (!fam.answers && fam.move !== "ack" && (topic === "food" || topic === "drink") && !more.replyTo) {
        // Agreed a short while ago, or already put to me by them: not a new thing to raise.
        if (now - (settled.get(o.id + "|" + topic) ?? -Infinity) < 900 || now - (settled.get(o.id + "|asked/" + topic) ?? -Infinity) < 300) return;
      }
      if (topic === "drink" && (fam.move === "offer" || fam.move === "together") && now - (noDrink.get(o.id) ?? -Infinity) < 28800) return;
      // They said no to joining in today. I do not ask again.
      if (self.day && fam.move === "together" && topic.startsWith("doing") && day.saidNo(o.id, topic, now)) return;
      // Only written lines speak: an opening needs its written chain, and a reply its written words. A plain honest answer is the one thing that everybody has.
      const move = self.strict && !more.lines && !more.replyTo ? self.written?.moveOf(id, key) : undefined, written = more.lines ?? (move ? self.written!.chain(o.id, move, slots.item) : undefined);
      if (self.strict && !written?.length && !PLAIN.has(id)) return;
      const voice = { manner: self.manner, close: o.relation === "partner" || o.relation === "friend" && o.warmth >= .8, ...(self.voice && { who: self.voice }), opening: !more.replyTo, back: self.back, near: nearness(o.relation), spoken: self.spoken };
      const made = written?.length ? written : render(id, slots, { ...voice, ...(!self.strict && { own: self.own }) }, more.bridge, more.askBack);
      // A wording that ends in a question of its own gets no "and you?" behind it.
      const all = self.fits && more.askBack ? made.filter(l => (l.match(/\?/g) ?? []).length < 2) : made;
      if (!all.length) return;
      const lastTwo = new Set(recent.slice(-2).map(r => r.text)), hour = new Set(recent.filter(r => now - r.at < 3600).map(r => r.text));
      const fresh = all.filter(l => !hour.has(l));
      let lines = fresh.length ? fresh : all.filter(l => !lastTwo.has(l));
      // A short reaction ("Mm.") may come again. Any other line wears out: then silence or a nod is better than the same words.
      // Only when a question waits for its answer do I take the words that everybody has. Worn comfort or praise gives way to a short reaction.
      if (self.day && id !== "ack") {
        lines = day.unworn(all, o.id, now);
        if (!lines.length && fam.move === "ack") { add(o, "ack", {}, key, sources, reasons, more); return; }
        if (!lines.length && more.replyTo && (fam.answers || fam.move === "accept" || fam.move === "decline")) {
          const general = written?.length || self.strict ? [] : render(id, slots, voice, more.bridge, more.askBack), left = day.unworn(general, o.id, now);
          lines = left.length ? left : [...all, ...general].filter(l => !lastTwo.has(l));
        }
      }
      if (!lines.length) return;
      const subject = more.subject ?? fam.subject;
      const c: Candidate = { listener: o.id, family: id, move: fam.move, subject, slots, lines, key: id + "/" + key, sources, reasons: [], score: 0, ...(more.news && { news: more.news }),
        ...(more.replyTo && { replyTo: more.replyTo }), ...(more.bridge && { bridge: true }), ...((more.invites ?? fam.invites) && { invites: more.invites ?? fam.invites }) };
      const push = (fact: string, points: number) => { if (points) c.reasons.push({ fact, points: Math.round(points * 1000) / 1000 }); };
      for (const [fact, points] of reasons) push(fact, points);
      push("relationship", o.warmth * 1.4);
      if (self.taste && fam.move !== "accept" && fam.move !== "decline" && !fam.answers) push("my way of talking", .9 * self.taste(id));
      push("sociability", self.sociability * 1.5);
      if (known(o.id, c, now, self.day ? DAY : STALE)) push("already told " + o.name, -20);
      // More of the same to the same ears is worth less each time. A new thing of my own life, or a thing I made, is new.
      const like = self.day && !more.replyTo && !sources.includes("goal") && !sources.includes("mind") && !id.startsWith("made") && !id.startsWith("offer") ? day.times(o.id, id, now) : 0;
      if (like) push("said the like to " + o.name + " today", -Math.min(4.4, 1.1 * like));
      const count = mine.get(o.id + "|" + subject);
      if (config.fade === "turns" && count && now - count.at < 600) push("said enough about this", -1.2 * count.n);
      if (self.busy) push("attention on my work", fam.move === "ask" || fam.move === "tease" || fam.move === "together" ? -1.5 : -.8);
      if (!more.replyTo) {
        push("want company", 3.8 * self.company);
        const mineAt = lastSaid.get(o.id) ?? -Infinity, theirs = lastHeard.get(o.id) ?? -Infinity;
        if (now - mineAt < 20) push("just spoke", -3);
        else if (mineAt > theirs && now - mineAt < 75) push("no answer to my last words yet", -2.5);
        if (lately > 2) push("talked a lot lately", -.5 * (lately - 2));
        push("quiet for a while", Math.min(1.5, (now - Math.max(mineAt, theirs, now - 270)) / 180));
      }
      c.score = Math.round(c.reasons.reduce((sum, r) => sum + r.points, 0) * 1000) / 1000;
      out.push(c);
    }
    /** The owner of a home hears "your place", not the own name. */
    const placeFor = (x: TalkFact, o: TalkOther) => x.whose && x.whose === o.name ? "your place" : x.place!;
    const goalLink = (text: string, activity?: string) => {
      let best = -1, score = config.link === "vector" ? .2 : 0;
      self.clauses.forEach((clause, i) => {
        const s = config.link === "vector" ? near(text, clause.words) : activity && self.kinds?.[i] === activity ? 1 : 0;
        if (s > score) { best = i; score = s; }
      });
      return best;
    };
    const sayGoal = (o: TalkOther, i: number, reasons: [string, number][], more: Parameters<typeof add>[6] = {}, now_ = false) => {
      const clause = self.clauses[i], words = !self.sheetOnly && clause && wordsFor(clause, o.name);
      // "Get it there somehow" means nothing to a listener who has not heard the part before it.
      if (i > 0 && /\b(?:it|them|those|that one)\b/i.test(clause?.words ?? "") && !told.has(toldKey(o.id, { family: "goal", subject: "goal", key: "goal/goal/" + (i - 1), news: "goal/" + (i - 1) }))) return;
      if (words) add(o, now_ ? "goal.now" : "goal", { words }, "goal/" + i, ["goal"], reasons, { ...more, subject: "goal", news: "goal/" + i });
    };

    /** My own worries, aims and thoughts that are fit for this listener's ears. */
    const onMind = (o: TalkOther) => fitSubjects(self.subjects, o, lastSaid.has(o.id) || lastHeard.has(o.id), key => told.has(o.id + "|" + key), goalLink, !!self.sheetOnly);
    /** Under "an answer answers" a line of my sheet opens a talk only while its cause holds. */
    const opening = (o: TalkOther, first: boolean) => [...(!self.fits || !self.written ? onMind(o) : onMind(o).flatMap((m): Fit[] => { const lines = m.lines?.filter(l => self.written!.opens(l, o)); return !lines ? [m] : lines.length ? [{ ...m, lines }] : []; })), ...(first && self.quiet?.(o, now - Math.max(lastSaid.get(o.id) ?? -Infinity, lastHeard.get(o.id) ?? -Infinity), lines => day.unworn(lines, o.id, now)) || [])];
    const source = (m: Fit): TalkSource => m.kind === "aim" ? "goal" : "mind";
    function initiate(o: TalkOther, bridge?: { replyTo: string }) {
      const more = bridge ? { ...bridge, bridge: true } : {};
      const lead = (points: number): [string, number][] => bridge ? [["spoken to", 2.2 + self.sociability], ["a new subject", points - 1]] : [["something to say", points]];
      const close = CLOSE.includes(o.relation), knows = heardFrom.get(o.id) ?? [];
      // Somebody who just said it needs no echo from me as news.
      const saidIt = (id: string) => knows.some(r => r.parsed.family.id === id && now - r.at < 600);
      for (const x of self.facts) {
        const age = now - x.at, item = x.item ?? "";
        if (x.kind === "made.drink" || x.kind === "made.food") {
          const tell = x.kind === "made.drink" ? "made.drink" : "made.food", offer = x.kind === "made.drink" ? "offer.drink" : "offer.food";
          if (age < 1800) add(o, tell, { item }, x.id, [x.source], lead(age < 300 ? 2 : 1.1), { ...more, news: x.id });
          if (age < 600 && !bridge) add(o, offer, { item }, x.id, [x.source], lead(2.4 + o.warmth * .6), { news: x.id });
        // Under "an answer answers" nobody reports an act that the other can see, and no sentence holds the name of a task.
        } else if (x.kind === "done" && (x.action || self.spoken) && age < 240) add(o, "done", x.action && !self.fits ? { doing: gerund(x.action) } : {}, x.id, [x.source], lead(1.2), more);
        else if (x.kind === "doing" && x.action && !bridge && !self.fits) add(o, "doing", { doing: gerund(x.action) }, x.id, [x.source], lead(.5));
        else if (x.kind === "plan" && x.place) {
          const due = x.dueSec ?? Infinity, place = placeFor(x, o);
          if (due < 360) add(o, "plan.soon", { place }, x.id + "/soon", [x.source], lead(3.2), more);
          else if (x.time) add(o, fnv((self.voice ?? "") + "/" + o.id) % 2 ? "plan" : "plan.later", { place, time: x.time }, x.id, [x.source], lead(due < 900 ? 2.2 : 1.2), more);
        } else if (x.kind === "hungry" && (x.level ?? 0) > .5) {
          if (!saidIt("need.hungry")) add(o, "need.hungry", {}, x.id, [x.source], lead(1.5 * (x.level ?? 0)), more);
          if (close && !bridge) add(o, "together.eat", {}, x.id + "/together", [x.source], lead(.5 + 1.5 * (x.level ?? 0)));
        } else if (x.kind === "tired" && (x.level ?? 0) > .65 && !saidIt("need.tired")) add(o, "need.tired", {}, x.id, [x.source], lead(1.3 * (x.level ?? 0)), more);
        else if (x.kind === "back" && self.strict && !bridge) add(o, "home.back", {}, x.id, [x.source], lead(2.2));
        else if (x.kind === "thirsty" && (x.level ?? 0) > .55) add(o, "need.thirsty", {}, x.id, [x.source], lead(1.2 * (x.level ?? 0)), more);
        else if (x.kind === "couldMake" && item && !bridge && close) add(o, "together.drink", { item }, x.id, [x.source], lead(1 + 1.5 * (x.level ?? 0)));
      }
      self.clauses.forEach((clause, i) => sayGoal(o, i, lead(.9 + (concerns(clause, o.name) ? .8 : 0) + (o.seen && goalLink(gerund(o.seen.action), o.seen.activity) === i ? .6 : 0)), more));
      for (const m of opening(o, !bridge)) add(o, m.family, m.slots, m.key, [source(m)], m.why ?? lead(m.points), { ...more, news: m.key, lines: m.lines });
      if (bridge) return;
      if (o.returned) add(o, "youback", {}, "back/" + Math.floor(now / 900), ["seen"], lead(1.5));
      if (o.seen) {
        const action = o.seen.action, ask = ASKS[action] ?? "ask.work";
        if (action !== "look outside" && action !== "rest" && action !== "lie down" && !/wash|brush|shower|eat|drink|pour/.test(action)) {
          add(o, ask, {}, "seen/" + action + (self.occasions ? "/" + o.seen.taskId : ""), ["seen"], lead(1.3 + 1.2 * self.openness));
          if (TEASES.includes(action) && close && self.playful) add(o, "tease." + action, {}, "seen/" + action, ["seen"], lead(1.6 + self.sociability));
          if (action === "watch" && !self.busy && !self.light) add(o, "together.watch", {}, o.seen.taskId, ["seen"], lead(1.2 + 1.5 * self.company));
        }
      }
      for (const r of knows) {
        const fam = r.parsed.family, age = now - r.at;
        if (fam.id.startsWith("plan") && fam.id !== "plan.soon" && r.parsed.slots.place && age > 240 && age < 14400)
          add(o, "ask.plan", { place: r.parsed.slots.place === "your place" ? "my place" : r.parsed.slots.place }, r.line, ["remembered"], lead(1.6));
        if (fam.id === "need.tired" && age > 300 && age < 7200) add(o, "ask.better", {}, r.line, ["remembered"], lead(1.6));
        if (fam.id === "need.hungry" && age > 180 && age < 3600) add(o, "ask.eaten", {}, r.line, ["remembered"], lead(1.6));
        if (fam.id === "goal" && age > 600 && age < 14400) add(o, "ask.goal", {}, r.line, ["remembered"], lead(1.4), { news: "ask.goal/later" });
        // Care goes on after the talk is over.
        if (fam.id.startsWith("worry.") && age > 600 && age < 14400) add(o, "ask.worry.still", {}, r.line, ["remembered"], lead(1.2 + o.warmth));
      }
      if (close && !knows.some(r => r.parsed.family.subject === "plan" || r.parsed.family.id === "goal")) add(o, "ask.day", {}, "day", ["remembered"], lead(.5 + self.openness));
      if ((has("hungry")?.level ?? 0) > .45 && close) add(o, "ask.hungry", {}, has("hungry")!.id + "/ask", ["needed"], lead(1.1));
    }

    function reply(o: TalkOther, h: HeardTalk, p: Parsed) {
      const fam = p.family, replyTo = h.line, doing = has("doing"), plan = has("plan");
      const q: [string, number] = ["asked a question", 9], spoken: [string, number] = ["spoken to", 3 + 2 * self.sociability];
      const answer = (id: string, slots: Slots, key: string, sources: TalkSource[], fit: number, back = false) => {
        add(o, id, slots, key + "/" + h.line, ["heard", ...sources], [q, ["it answers the question", fit]], { replyTo, subject: fam.subject });
        if (back && !(heardFrom.get(o.id) ?? []).some(r => r.parsed.family.subject === fam.subject && r.parsed.family.move !== "ask"))
          add(o, id, slots, key + "/back/" + h.line, ["heard", ...sources], [q, ["it answers the question", fit], ["curious about them too", .9 * self.openness + .4 * o.warmth - .3]], { replyTo, askBack: true, subject: fam.subject });
      };
      const nod = () => {
        if (self.fits && !mayNod(p, h, now)) return;
        const c: Candidate = { listener: o.id, family: "ack", move: "ack", subject: fam.subject, slots: {}, lines: [], key: "nod/" + h.line, sources: ["heard"], nod: true, replyTo,
          reasons: [{ fact: "spoken to", points: 3 }, { fact: "a nod is enough", points: Math.round((2.5 * (1 - self.sociability) + (self.busy ? 2.5 : 0)) * 1000) / 1000 }, { fact: "relationship", points: Math.round(o.warmth * 1400) / 1000 }], score: 0 };
        c.score = Math.round(c.reasons.reduce((s, r) => s + r.points, 0) * 1000) / 1000;
        out.push(c);
      };
      const mine = self.fits ? self.written?.replies(o.id, h.text) : undefined;
      if (self.fits && fitReply({ self, o, h, p, own: toldText.get(o.id)?.at(-1), wrote: wrote.get(o.id), mine, close: CLOSE.includes(o.relation), add, nod })) return;
      // A comfort that is itself a question ("Is it more than you can manage?") asks about my worry.
      const asks = p.askBack ? asked.get(o.id)?.asks : fam.asks ?? (fam.id === "ack.worry" && (p.kind === "yes_no" || p.kind === "open") ? "worry" as const : undefined);
      // Under "an answer answers" an "and you?" is a question whatever stood before it.
      if (p.askBack && fam.answers !== asked.get(o.id)?.asks && !(self.fits && now - (asked.get(o.id)?.at ?? -Infinity) < 60)) return;
      // We both asked at the same moment and I have just answered: their "and you?" asks for nothing new.
      if (p.askBack && self.sheetOnly && now - (answered.get(o.id + "|" + fam.subject) ?? -Infinity) < 90) return;
      switch (asks) {
        case "want": case "join": {
          const drink = fam.subject === "drink", item = p.slots.item;
          const want = fam.invites === "watch" ? self.busy ? .1 : .45 + .4 * self.company
            : drink ? (item && item === self.habit ? Math.max(.55, self.thirst) : self.thirst * .7) : self.hunger;
          const [yes, no] = asks === "want" ? ["want.yes", "want.no"] : ["join.yes", "join.no"];
          const words = (line?: string) => line ? { lines: [line] } : {};
          if (!drink || item && item === self.habit) add(o, yes, item ? { item } : {}, "yes/" + h.line, ["heard", "needed"], [q, [drink ? "I would like a drink" : fam.invites === "watch" ? "I would like company" : "I am hungry", 6 * want]], { replyTo, invites: fam.invites, subject: fam.subject, ...words(mine?.yes) });
          add(o, no, {}, "no/" + h.line, ["heard", "needed"], [q, ["I do not want it now", 6 * (1 - want) + (self.busy ? 1 : 0)]], { replyTo, subject: fam.subject, ...words(mine?.no) });
          if (mine?.not_now) add(o, no, {}, "later/" + h.line, ["heard", "needed"], [q, ["not now", 6 * (1 - want) + (self.busy ? 2.6 : -1.4)]], { replyTo, subject: fam.subject, lines: [mine.not_now] });
          break;
        }
        case "goal": {
          const i = goalTold.get(o.id), clause = i === undefined ? undefined : self.clauses[i], done = has("done");
          const fits = (x?: TalkFact) => !!x?.action && !!clause && (config.link === "vector" ? near(gerund(x.action) + " " + (x.item ?? ""), clause.words) >= .2 : !!x.activity && self.kinds?.[i!] === x.activity);
          if (fits(doing)) answer("ans.goal.now", {}, "goal/" + (i ?? ""), ["goal", "done"], 3.3);
          else if (fits(done)) answer("ans.goal.did", {}, "goal/" + (i ?? ""), ["goal", "done"], 3.3);
          else if (doing?.action && !self.fits) answer("ans.goal.after", { doing: gerund(doing.action) }, "goal/" + (i ?? ""), ["goal", "done"], 3.3);
          else answer("ans.goal.no", {}, "goal/" + (i ?? ""), ["goal", "done"], 3.3);
          break;
        }
        case "doing": case "progress": case "day": {
          const text = doing?.action ? gerund(doing.action) + " " + (doing.item ?? "") : h.text;
          const i = asks === "day" || doing ? goalLink(asks === "day" ? h.text : text, doing?.activity) : -1;
          if (i >= 0) {
            sayGoal(o, i, [q, ["it answers the question", 3.4]], { replyTo }, asks !== "day");
            if (asks !== "day" && told.has(toldKey(o.id, { family: "goal", subject: "goal", key: "goal/goal/" + i, news: "goal/" + i }))) answer("ans.same", {}, "same/" + i, ["goal", "remembered"], 3.2);
          }
          if (asks === "day") {
            if (plan?.place && plan.time) answer("plan", { place: placeFor(plan, o), time: plan.time }, plan.id, ["planned"], 3.8, true);
            else if (i < 0 && self.clauses.length) self.clauses.forEach((_, n) => sayGoal(o, n, [q, ["it answers the question", 2.6 - n * .3]], { replyTo }));
            // With a voice sheet an aim is an answer in my own words. Without ready words I say only that there is something.
            const aims = self.sheetOnly ? onMind(o).filter(m => m.kind === "aim") : [];
            aims.forEach((m, n) => add(o, m.family, m.slots, m.key, ["heard", "goal"], [q, ["it answers the question", 2.6 - n * .3]], { replyTo, news: m.key, lines: m.lines }));
            if (self.sheetOnly && !plan && !aims.length && self.clauses.length) answer("ans.day.some", {}, "some", ["goal"], 3, true);
            else if (!plan && !(self.sheetOnly ? aims.length : self.clauses.some(c => wordsFor(c, o.name)))) answer("ans.day.none", {}, "none", ["planned"], 3, true);
          } else if (asks === "doing" && doing) {
            if (doing.action === "cook" && doing.item) answer("ans.cook", { item: doing.item }, doing.id, ["done"], 3.6);
            else if (doing.action === "read") answer((doing.progress ?? 0) < .25 ? "ans.read.start" : "ans.read.on", {}, doing.id, ["done"], 3);
            else if (doing.action === "watch") answer("ans.watch", {}, doing.id, ["done"], 3);
            else answer("ans.plain", {}, doing.id, ["done"], 2.4);
          } else if (doing) answer((doing.progress ?? 0) < .25 ? "ans.start" : (doing.progress ?? 0) > .75 ? "ans.end" : "ans.mid", doing.action && !self.fits ? { doing: gerund(doing.action) } : {}, doing.id, ["done"], 3);
          else {
            const done = has("done");
            if (done?.action && now - done.at < 600 && !self.fits) answer("done", { doing: gerund(done.action) }, done.id, ["done"], 3);
            else answer("ans.idle", {}, "idle", ["done"], 2.4);
          }
          break;
        }
        case "when": if (plan?.time) answer("ans.when", { time: plan.time }, plan.id, ["planned"], 3.5); break;
        case "still": if (plan?.time) answer("ans.still.yes", { time: plan.time }, plan.id, ["planned"], 3.5); else answer("ans.still.no", {}, "noplan", ["planned"], 3); break;
        case "eaten": {
          const ate = has("ate");
          answer(!ate ? "ans.eaten.no" : now - ate.at < 300 ? "ans.eaten.just" : "ans.eaten.yes", {}, ate?.id ?? "noate", ["done"], 3.3, true);
          break;
        }
        case "worry": {
          const mine = (self.subjects ?? []).filter(s => s.kind === "worry" && told.has(o.id + "|mind/" + s.id)).sort((a, b) => (b.weight ?? 1) - (a.weight ?? 1))[0];
          if (mine) answer((mine.weight ?? 1) >= 2 ? "ans.worry.heavy" : "ans.worry.light", {}, "mind/" + mine.id, ["mind"], 3.3);
          else if (self.fits) answer("ans.none", {}, "none", ["heard"], 1);
          break;
        }
        case "hungry": answer(self.hunger > .45 ? "ans.hungry.yes" : "ans.hungry.no", {}, "hunger", ["needed"], 3.3, true); break;
        case "tired": answer(self.tiredness > .55 ? "ans.tired.yes" : "ans.tired.no", {}, "tired", ["needed"], 3.3); break;
        default: {
          // A statement asks for nothing. Words, a nod or silence are all open.
          if (fam.move === "decline" && asked.get(o.id)?.asks === "want" && now - asked.get(o.id)!.at < 60)
            add(o, "ack.later", {}, h.line, ["heard"], [["they said no", 1.2 + 2 * self.sociability]], { replyTo, subject: fam.subject });
          if (fam.move === "ack" || fam.move === "accept" || fam.move === "decline" || fam.id === "back") return;
          const more = { replyTo, subject: fam.subject }, key = h.line;
          nod();
          // A line of a sheet that tells no trouble gets no comfort, and news gets interest.
          const calm = self.fits && !!p.kind && p.kind !== "trouble";
          if (fam.move === "tease") { add(o, "ack.fun", {}, key, ["heard"], [spoken, ["teased", 1.2]], more); return; }
          if (fam.id === "youback") { add(o, "back", {}, key, ["heard", "done"], [spoken, ["it is true", 1.5]], more); return; }
          const answered = fam.move === "answer";
          if (fam.subject === "worry" && fam.move === "tell" && CLOSE.includes(o.relation) && !calm) add(o, "ask.worry", {}, "care/" + key, ["heard"], [spoken, ["I care how they are", .6 + 2 * o.warmth]], more);
          // What they said can bring one of my own thoughts up.
          if (config.link === "vector" && fam.move === "tell") for (const m of onMind(o)) if (shares(p.slots.words ?? h.text, m.slots.words ?? ""))
            add(o, m.family, m.slots, m.key, ["heard", source(m)], [spoken, ["what they said reminds me", 1.5 + m.points]], { replyTo, subject: "mind", news: m.key, lines: m.lines });
          add(o, fam.subject === "worry" ? calm ? "ack" : "ack.worry" : fam.subject === "mind" ? calm && p.kind === "news" ? "ack.oh" : "ack.mind" : fam.id === "goal" ? "ack.luck" : fam.subject === "plan" && !answered ? "ack.care" : fam.id === "need.tired" ? "ack.rest"
            : fam.id.startsWith("made") || fam.id === "done" || fam.id.startsWith("ans.read") || fam.id === "ans.cook" ? "ack.nice" : "ack",
            {}, key, ["heard"], [spoken, ["short answer", answered ? .2 : .8 + (self.busy ? 1.2 : 0)]], more);
          if (fam.id.startsWith("made")) {
            const drink = fam.subject === "drink", want = drink ? (p.slots.item === self.habit ? Math.max(.5, self.thirst) : self.thirst * .7) : self.hunger;
            if (!drink || p.slots.item === self.habit) add(o, "want.yes", {}, "take/" + key, ["heard", "needed"], [spoken, [drink ? "I would like a drink" : "I am hungry", 5 * want - 1]], { ...more, invites: drink ? "pour" : "eat" });
          }
          const hungry = has("hungry"), tired = has("tired");
          if ((fam.id === "need.hungry" || fam.id === "ans.hungry.yes" || fam.id === "ans.eaten.no") && !p.askBack) {
            if (hungry && (hungry.level ?? 0) > .4 && !answered) add(o, "too", {}, "too/" + key, ["heard", "needed"], [spoken, ["I feel the same", 1.5 + (hungry.level ?? 0)]], more);
            if (self.hunger > .3 && CLOSE.includes(o.relation)) add(o, "together.eat", {}, "eat/" + key, ["heard", "needed"], [spoken, ["we could eat together", 1 + 2 * self.hunger]], more);
            for (const x of self.facts) if (x.kind === "made.food" && x.item && now - x.at < 1800) add(o, "offer.food", { item: x.item }, x.id + "/" + key, ["heard", x.source], [spoken, ["I have food to share", 3]], more);
          }
          if (fam.id === "need.thirsty") for (const x of self.facts) {
            if (x.kind === "made.drink" && x.item && now - x.at < 1800) add(o, "offer.drink", { item: x.item }, x.id + "/" + key, ["heard", x.source], [spoken, ["I have a drink to share", 3]], more);
            if (x.kind === "couldMake" && x.item) add(o, "together.drink", { item: x.item }, x.id + "/" + key, ["heard", x.source], [spoken, ["I could make one", 2.2]], more);
          }
          if (fam.id === "need.tired" && tired && (tired.level ?? 0) > .55) add(o, "too", {}, "too/" + key, ["heard", "needed"], [spoken, ["I feel the same", 1.6]], more);
          if ((fam.id === "plan.later" || fam.id === "plan.soon") && !answered) add(o, "ask.when", {}, key, ["heard"], [spoken, ["they did not say when", 1 + 1.5 * self.openness]], more);
          if (fam.id === "goal") {
            // "Did you get to it yet?" does not fit somebody who has just said what they still mean to do. That question is for later.
            if (!self.spoken) add(o, "ask.goal", {}, key, ["heard"], [spoken, ["curious how it goes", .6 + 1.5 * self.openness]], { ...more, news: "ask.goal" }); // one such question per listener is enough for a morning
            const i = goalLink(p.slots.words ?? h.text);
            if (i >= 0) sayGoal(o, i, [spoken, ["my own plan is close to theirs", 2]], { replyTo });
          }
          const mine = asked.get(o.id);
          if (mine?.asks === "day" && now - mine.at < 60 && (fam.id === "ans.day.none" || fam.id === "plan" || fam.id === "goal")) {
            // They told me theirs after I asked. Mine is a fair thing to tell now.
            if (plan?.place && plan.time) add(o, "plan", { place: placeFor(plan, o), time: plan.time }, plan.id, ["heard", "planned"], [spoken, ["they told me theirs", 1.8]], more);
            else self.clauses.forEach((_, n) => sayGoal(o, n, [spoken, ["they told me theirs", 1.6 - n * .3]], { replyTo }));
          }
          if (!self.busy || self.sociability > .6) initiate(o, { replyTo });
        }
      }
    }

    for (const o of others) {
      if (pending && pending.from === o.id) {
        const parsed = reading(pending);
        if (parsed) reply(o, pending, parsed);
      } else if (!pending && o.warmth >= .4) initiate(o);
    }
    return out;
  }
  function unsay() {
    const saved = undo;
    if (!saved) return;
    books.forEach((m, i) => { m.clear(); for (const [k, v] of saved.copy[i]!) m.set(k, v); });
    rewrite(saved.wrote); commitments = saved.commitments; lastOwn = saved.lastOwn; recent.length = Math.min(recent.length, saved.recent); undo = undefined;
  }
  // A question about a line has that line's ID inside its key. Retain the link after the cut even when the last utterance is subsequently withdrawn.
  const before = (key: string) => key.replace(/\/((?:line|task)-\d+)$/, "/before/$1");
  const clock = sections({ day: day.clock, fit: { save: kept.save, load: (saved?: string) => saved === undefined ? wrote.clear() : kept.load(saved) },
    local: checkpoint({told,toldText,mine,heardFrom,lastSaid,lastHeard,asked,recent,goalTold,settled,noDrink,answered}, () => ({commitments,lastOwn,undo}), state => {
      ({commitments,lastOwn,undo} = state);
      for (const [k,v] of [...told]) if (before(k)!==k) { told.delete(k); told.set(before(k),v); }
      const history = undo?.copy[books.indexOf(told)];
      if (history) for (const pair of history) pair[0] = before(pair[0]);
    }) });
  return { hear, said, propose, unsay, clock,
    /** A written opening that I said outside this memory (a greeting, a goodbye, a request for a thing): I know my own words, so I can read the reply to them. */
    spoke: (to: string, line: string, now: number) => { toldText.set(to, [...toldText.get(to) ?? [], line].slice(-40)); lastSaid.set(to, now); },
    /** What this person said yes to or proposed, and still means to do. */
    commitments: (now: number) => commitments.filter(c => now - c.at < 240),
    done: (c: Commitment) => { commitments = commitments.filter(x => x !== c); },
    heard: (from: string) => heardFrom.get(from) ?? [], lastOwn: () => lastOwn, recent: () => recent };
}
export type TalkMemory = ReturnType<typeof talkMemory>;
