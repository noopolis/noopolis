import { loanLabel, missingSupply, personalItem, requestedItem } from "./personal-loans.ts";
import { gestureTargets } from "./society-gesture.ts";
import { canPrepare } from "./society-servings.ts";
import { localDuties, mealAtHand, readyDrink, surroundings } from "./personal-surroundings.ts";
import { relationTo } from "./personal-expression.ts";
import { subjects, subjectAnswer } from "./personal-subjects.ts";
import { morning } from "./personal-pace.ts";
import { matchHomeProp } from "./society-home-rooms.ts";
import { attention } from "./personal-attention.ts";
import { conversation, conversationTopic } from "./personal-conversation.ts";
import { requiresBothHands, cardboardSupply, DRAWING_PAPER, packageLabel, reachOf, spotDistance } from "@noopolis/model";
import { hash, type AgentMindSpec, type WorldView } from "./society-bodies.ts";
import { interests, rhythms, snapshotNeeds, workLength } from "./personal-interests.ts";
import { visitPlan } from "./society-continuity.ts";
import { deriveHabitProfile } from "./society-sleep.ts";
import { deriveCognitiveStyle } from "./society-psyche.ts";
import { cannotGive, handsFull } from "./society-carrying.ts";
import { supportedOffers } from "./society-offers.ts";
import { aboard } from "./society-transit.ts";
import type { BodyBudget } from "./society-interoception.ts";
import type { World } from "./society-world.ts";
import { refusedActs } from "./personal-refusals.ts";
import { topicOf } from "./personal-speech.ts";
import { actKey, advanceNeeds, type Drive, type Intention, type Needs, type Option, type PersonalFacts, type Speech } from "./personal-choice.ts";

const unit = (key: string) => hash(key) / 4294967296;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const round = (x: number) => Math.round(x * 1e6) / 1e6;

export function inReach(world: World, id: string, other: string) {
  const place = world.placeOf(id);
  return !!place && other !== id && world.inSight(id, other) && !world.sleeping(other)
    && (place.kind === "home" ? world.roomOf(id) === world.roomOf(other)
      : spotDistance(world.earshot(id), world.earshot(other)) <= reachOf("normal", 1, place.setup.quiet));
}

function disposition(spec: AgentMindSpec, seed: string) {
  const { ocean } = deriveCognitiveStyle(spec, seed);
  const traits = spec.traits?.join(" ") ?? "";
  const outgoing = /outgoing|talkative|warm|friendly/i.test(traits) ? .18 : /quiet|shy|reserved/i.test(traits) ? -.18 : 0;
  return { sociability: clamp(ocean.extraversion + outgoing), diligence: ocean.conscientiousness, openness: ocean.openness,
    habit: deriveHabitProfile(spec, seed).beverage ?? "wash", tastes: {} as Record<string, number> };
}

const places: Record<string, [string, Drive][]> = {
  kitchen: [["meal", "hunger"], ["drink", "comfort"]], "living room": [["read", "curiosity"], ["laptop", "duty"], ["music", "duty"], ["sewing", "duty"]],
  bathroom: [["wash", "comfort"]], bedroom: [["rest", "tiredness"]],
};
function activity(action: string, habit: string): [string, Drive, number] | undefined {
  switch (action) {
    case "eat": case "get snack": return ["eat", "hunger", action === "eat" ? 600 : 45];
    case "cook": return ["meal", "duty", 180];
    case "drink": return ["sip", "comfort", 7];
    case "pour cup": return ["pour", "comfort", 20];
    case "cut cardboard": return ["cut", "duty", 90];
    case "draw": case "sketch": return ["drawing", "duty", 180];
    case "check balance": return ["budget", "duty", 2];
    case "make coffee": case "make mate": case "make tea": return action === "make " + habit ? ["drink", "comfort", 75] : undefined;
    case "wash hands": case "brush teeth": case "wash face": return ["wash", "comfort", 30];
    case "take shower": return ["wash", "comfort", 300];
    case "read": case "watch": case "look outside": return [action, "curiosity", action === "look outside" ? 15 : 240];
    case "practice": case "play": return ["music", "duty", 300];
    case "sew mask": case "hem": return ["sewing", "duty", 180];
    case "use laptop": return ["laptop", "duty", 180];
    case "write": return ["writing", "duty", 180];
    case "write list": return ["shopping", "duty", 45];
    case "rest": case "lie down": return ["rest", "tiredness", 180];
    case "unpack groceries": return ["unpack", "duty", 90];
    default: return undefined;
  }
}

/** Personal history lives in this closure. Nothing here observes another person's private state. */
export function personalMemory(spec: AgentMindSpec, seed: string, personal = false) {
  const sharing = personal ? subjects(spec.id) : undefined;
  const talk = personal ? conversation(spec) : undefined;
  const { id } = spec, p = disposition(spec, seed), profile = [spec.role, ...spec.traits ?? [], id].join("/");
  const draw = (tag: string) => unit(seed + "/" + profile + "/" + tag);
  const pace = personal ? morning(seed,id,p) : undefined;
  const focus = personal ? attention(p.sociability, draw) : undefined;
  const needed = personalItem(spec.goal), jobs = interests(spec), rates = snapshotNeeds(rhythms(p, draw));
  const refusals = refusedActs(id);
  let trip: { option: Option; to: string; asked?: boolean } | undefined;
  const recent: PersonalFacts["recent"][number][] = [];
  const greeted = new Map<string, number>(), asked = new Map<string, number>();
  let intention: Intention | undefined, previous: number | undefined, current: Drive | undefined;
  let needs: Needs = { hunger: .1 + .27 * draw("breakfast"), tiredness: .08 + .23 * draw("rest"), company: .22 + .6 * draw("company"), duty: .25 + .55 * p.diligence,
    curiosity: .15 + .63 * p.openness, comfort: .23 + .5 * draw("comfort") };
  if (pace) {
    needs.hunger = .08 + .52 * pace.appetite;
    needs.comfort = .12 + .68 * pace.washing;
  }
  let expecting: string | undefined;
  const lent = new Map<string, number>();
  let kettle: "hot" | "poured" | undefined, inspected = false;
  const searched = new Set<string>(), requested = new Set<string>();
  let firstObservation = Infinity, awaiting = 0, lastTalk = -Infinity;
  let promised: { item: string; to: string; until: number } | undefined;
  const fresh = (map: Map<string, number>, who: string, now: number) => now - (map.get(who) ?? -Infinity) < 1800;
  function observe(world: World, view: WorldView, body: BodyBudget | undefined): PersonalFacts {
    const me = world.of(id), now = world.seconds(), busy = world.activeTasks.has(id);
    const initial = previous === undefined || firstObservation === now && recent.length === 0;
    pace?.update(now,busy);
    if (talk && promised && (!world.nextTo(id,promised.to) || promised.until < now)) promised = undefined;
    const place = world.placeOf(id), room = world.zoneOf(id) ?? me.spot ?? "";
    needs = advanceNeeds(needs, now - (previous ?? now), current, rates);
    previous = now;
    firstObservation = Math.min(firstObservation, now);
    if (body) {
      needs.hunger = Math.max(needs.hunger, body.hunger);
      needs.tiredness = Math.max(needs.tiredness, body.fatigue);
      needs.comfort = Math.max(needs.comfort, body.stress, body.hydration);
    }
    snapshotNeeds(needs);
    if (!busy && current) { current = undefined; intention = undefined; }
    if (intention && intention.until <= now) intention = undefined;
    while (recent.length && now - recent[0]!.at > 480) recent.shift();
    const menu = world.targets(id), fields = menu.fields, handle = (who: string) => "@" + world.handles.get(who);
    const inEarshot = [...world.handles.keys()].filter(who => inReach(world, id, who) && fields["say.to"]?.includes(handle(who))).map(other => {
      const tie = spec.ties?.find(t => t.other === other), familiar = !!tie || !!spec.knows?.includes(other);
      const warmth = tie?.strength !== undefined ? tie.strength / 5 : familiar ? .55 : .05;
      return { id: other, familiar, warmth, greeted: focus ? focus.met(other) : fresh(greeted, other, now) };
    });
    const carried = (label: RegExp) => me.items.some(i => label.test(i.label));
    const here = world.propContext(id);
    const nearby = pace ? surroundings(world,id) : undefined;
    const plate = nearby && mealAtHand(nearby);
    const drink = nearby && readyDrink(nearby,p.habit);
    const likesBooks = jobs.has("read") || (pace?.taste("read") ?? -1) > 0;
    const prepared = plate && (needs.hunger > .22 || recent.some(a => a.ok && a.key.startsWith("use/") && (a.goal === "meal" || a.goal === "eat")));
    if (talk && me.gestures?.some(g => g.from === expecting && g.at >= awaiting - 15 && g.at <= now)) awaiting = 0;
    const drawing = jobs.has("drawing") && (menu.dependent?.["use.action"]?.options.pencils?.includes("draw") || me.items.some(i => DRAWING_PAPER.test(i.label)) || !!here.paper.length);
    const cutting = jobs.has("cut") && (spec.age ?? 18) >= 13;
    const missingTool = missingSupply(!!drawing, cutting, needed, label =>
      (label === "pencils" && !!here.drawing.length) || (label === "scissors" && !!here.scissors)
      || me.items.some(i=>loanLabel(i.label) === label));
    const supply = (item: string) => !!missingTool && loanLabel(item) === missingTool;
    const nearTool = fields["take.item"]?.find(supply);
    if (place?.id === spec.home && room && !nearTool && missingTool) searched.add(missingTool + "/" + room);
    talk?.notice(world, fields["take.item"] ?? [], room);
    let question = "", requestedTool: string | undefined, cue: PersonalFacts["cue"];
    for (const line of me.heard) {
      if (line.read || (line.untilSec ?? now) > now) continue;
      line.read = true;
      if (!line.called || line.toward || line.band !== "clear" || now - (line.untilSec ?? now) > 40) continue;
      const who = inEarshot.find(x => world.nameOf(x.id) === line.speaker);
      if (!who) continue;
      if (!talk || expecting === who.id) awaiting = 0;
      const topic = talk ? conversationTopic(line.text) : topicOf(line.text);
      if (!topic || topic === "hello" && (focus ? fresh(greeted, who.id, now) : who.greeted)) continue;
      if (topic === "request" || topic === "hello" || line.text.includes("?") || topic === "leaving") {
        requestedTool = requestedItem(line.text);
        const request = topic === "request" && me.items.find(x => x.kind !== "money" && requestedTool === loanLabel(x.label));
        question = line.text;
        cue = { ...(focus && { delay: focus.delay(line, world.activeTasks.get(id)) }), source: line.line, speaker: who.id, topic, ...(request && { request: packageLabel(request) }) };
        break;
      }
    }
    const waitingReason = busy ? "finish current work" : now < awaiting ? "listen for reply"
      : place && (world.isStaff(id, place) || spec.stationary) ? "on duty at " + place.name
      : place?.kind !== "home" ? "watch for activity" : "short rest";
    const legal: Option[] = [{ verb: "wait", params: waitingReason === "short rest" ? {} : { for: waitingReason }, drive: "tiredness", goal: "pause", finish: true }];
    const add = (o: Option) => {
      if (!menu.unavailable?.includes(o.verb)) legal.push(o);
    };
    const speak = (s: Speech, basis?: Option["basis"]) => add({ verb: "say", params: { to: handle(s.listener) },
      goal: s.act, drive: "company", finish: true,
      speech: talk ? { ...s, expression: talk.expression(world,s,requestedTool) } : s, ...(basis && { basis }) });
    const canGive = (item: string, to: string) => {
      const owned = me.items.find(x => x.kind !== "money" && packageLabel(x) === item);
      const task = world.activeTasks.get(id);
      if (!owned || cannotGive(me, owned, 1, true) || task && (task.toolId === owned.id || task.materialId === owned.id
        || requiresBothHands(task.prop, task.action))) return false;
      return fields["hand.item"]?.includes(item) && (menu.dependent?.["hand.to"]?.options[item] ?? fields["hand.to"])?.includes(handle(to));
    };
    const reached = visitPlan(world, spec, view).reached;
    const leg = [...spec.day ?? []].sort((a,b) => a.at-b.at).find(l => l.at >= view.minute - 30 && l.to !== place?.id && !reached.has(l.at));
    const destination = leg && world.places.get(leg.to)?.name;
    const due = leg && destination ? { goal: "visit/" + leg.to, seconds: (leg.at - view.minute) * 60 - now % 60 } : undefined;
    const ride = view.where(id).riding, ways: Option[] = [];
    if (trip && place?.id === trip.to) trip = undefined;
    if (!ride && leg && due && due.seconds <= 0 && destination && fields["go.to"]?.includes(destination)) {
      const way = (to: string, motive?: string) => ways.push({ verb: "go", params: { to }, goal: due.goal, drive: "duty", finish: true, ...(motive && { motive }) });
      way(destination);
      // The lines that stop here and there are public. Somebody who always takes one prefers it.
      for (const line of world.linesAt(id)) if (view.transit?.lines[leg.to]?.some(l => l.line === line.line))
        way(line.name, leg.by && line.name.toLowerCase().includes(leg.by.toLowerCase()) ? "my usual way" : undefined);
    }
    const departing = refusals.open(world, ways).legal.length > 0;
    const wants = (goal: string) => {
      if (pace) {
        if (goal === "meal" && plate) return false;
        if (goal === "drink" && drink) return false;
        if (goal === "pour" && drink && !kettle) return !handsFull(me);
        if (goal === "eat" && prepared) return true;
        if (goal === "wash" && (needs.comfort < .38 || pace.seen.has("take shower"))) return false;
        if (goal === "read") return place?.kind === "home" && room !== "bathroom" && here.books.some(book => me.items.some(i => i.id === book.id))
          && (jobs.has(goal) || pace.taste(goal) > -.25);
        if (goal === "watch" && pace.taste(goal) < -.8) return false;
      }
      if (goal === "drawing") return drawing;
      if (goal === "cut") return cutting;
      if (goal === "drink") return !kettle && p.habit !== "milk";
      if (goal === "rest") return needs.tiredness > .45;
      if (goal === "eat") return needs.hunger > .3;
      if (goal === "budget") return !inspected && jobs.has(goal);
      if (goal === "pour") return kettle === "hot" && !handsFull(me);
      if (goal === "sip") return kettle === "poured" || body && body.hydration > .35;
      if (goal === "laptop") return jobs.has(goal) && carried(/laptop/i);
      if (["meal","music","sewing","drawing","writing","shopping","cut"].includes(goal)) return jobs.has(goal);
      return goal !== "read" || carried(/book/i);
    };
    const motive = (goal: string) => goal === "pour" || goal === "sip" ? "finish my drink" : jobs.get(goal);
    const stop = trip && aboard(ride) && !trip.asked ? world.places.get(trip.to)?.name : undefined;
    if (trip && stop) add({ ...trip.option, params: { to: stop }, motive: "my stop" });
    if ((!busy || departing) && (!ride || aboard(ride))) {
      for (const way of ways) add(way);
      if (nearby && !busy) {
        const duties = localDuties(nearby,room,fields["go.to"] ?? [],menu.dependent?.["use.action"]?.options ?? {},recent,!!spec.stationary);
        for (const duty of duties) add(duty);
      }
      if (!spec.stationary && place?.kind === "home") for (const to of fields["go.to"] ?? []) {
        // A familiar work surface is a place to look. Nobody can see through a wall.
        if (to === "kitchen" && place.id === spec.home && !nearTool && ((missingTool && (drawing || cutting) && !searched.has(missingTool + "/" + to))
          || (cutting && here.scissors && !recent.some(r => r.goal === "cut")))) {
          add({ verb: "go", params: { to }, goal: missingTool ? "tools" : "cut", drive: "duty", finish: false, motive: "look at the work table" });
        }
        if (room === "bathroom" && to === "living room" && !recent.some(r => r.goal === "leave bathroom" && r.ok))
          add({ verb: "go", params: { to }, goal: "leave bathroom", drive: "comfort", finish: true, motive: "finished washing" });
        for (const [goal, drive] of places[to] ?? []) {
          if (!wants(goal)) continue;
          const why = motive(goal);
          if (!recent.some(r => r.ok && r.goal === goal && now - r.at < 360))
            add({ verb: "go", params: { to }, goal, drive, finish: false, ...(why && { motive: why }) });
        }
      }
      for (const [thing, actions] of Object.entries(menu.dependent?.["use.action"]?.options ?? {})) for (const action of actions) {
        const kind = activity(action, p.habit);
        if (!kind || world.workInSight(id).exclusive.has(thing)) continue;
        const [goal, drive, requiresSec] = kind;
        if (nearby) {
          if (canPrepare(world,id,action) === false) continue;
          if (nearby.seats.some(s => s.thing === thing && !s.free && !s.takenBy?.includes(id) && (thing !== "table" || action === "eat"))) continue;
          if (action === "get snack" && plate) continue;
        }
        if (!wants(goal)) continue;
        if (recent.some(r => r.ok && r.goal === goal && r.key.startsWith("use/") && now-r.at < 360 && !(prepared && action === "eat" && r.key.includes("get snack")))) continue;
        const why = prepared && action === "eat" ? "prepared " + plate!.item : motive(goal);
        const use: Option = { verb: "use", params: { thing, action }, goal, drive, requiresSec, finish: true, ...(why && { motive: why }) };
        if (pace && place?.kind === "home") {
          const prop = matchHomeProp(room,thing,action,here);
          if (prop?.ok) {
            const session = pace.length(use,prop.durationSec,initial);
            if (session) { use.session = session; use.requiresSec = session.durationSec; }
          }
        } else workLength(use, p, actions, (due?.seconds ?? 86400) / 60);
        add(use);
      }
      for (const item of fields["take.item"] ?? []) {
        const material = cutting && here.scissors && !here.cardboard.length && cardboardSupply(item);
        if ((supply(item) || material) && !handsFull(me)) add({ verb: "take", params: { item }, goal: "tools", drive: "duty", finish: true, motive: "needed for my work" });
      }
      for (const offer of supportedOffers(world.offers, world.state)) if (offer.to === id && world.nextTo(id, offer.from)
        && offer.item.kind !== "money" && !handsFull(me, offer.item) && fields["take.item"]?.includes(packageLabel(offer.item)))
        add({ verb: "take", params: { item: packageLabel(offer.item) }, goal: "accept", drive: "duty", finish: true, basis: "offer", ...(talk && { target: offer.from }) });
    }
    if (promised && promised.until > now && canGive(promised.item, promised.to)) add({ verb: "hand", params: { item: promised.item, to: handle(promised.to) },
      goal: "give", drive: "duty", finish: true, basis: "request" });
    if (cue) {
      const { topic, speaker: listener, source, request } = cue;
      if (topic === "request") {
        if (request && !departing && canGive(request, listener)) {
          if (talk) add({ verb:"hand", params:{item:request,to:handle(listener)}, goal:"give", drive:"duty", finish:true, basis:"request", target:listener });
          speak({ act: "offer", listener, topic, source, fact: request }, "request");
        }
        else speak({ act: "decline", listener, topic, source });
      } else {
        const fact = topic === "work" && talk ? subjectAnswer(question,world,id,listener,destination,talk.ingredient(world.activeTasks.get(id)?.taskId),likesBooks)
          : topic === "payment" && world.shopFloor(place)?.baskets.get(id)?.length ? "ready"
          : topic === "food" && needs.hunger > .4 ? "hungry" : topic === "wellbeing" && needs.tiredness > .55 ? "tired" : undefined;
        if (talk && (topic === "hello" || topic === "leaving" || fact === "Sure." || fact === "I like it so far.")
          && gestureTargets(world,id).includes(handle(listener))) {
          add({ verb:"use", params:{thing:handle(listener),action:"nod"}, goal:"acknowledge", drive:"company", finish:true, target:listener });
        }
        speak({ act: "answer", listener, topic, source, ...(fact && { fact }) });
      }
    } else for (const other of inEarshot) {
      const listener = other.id;
      if (!other.familiar || other.warmth < .4) continue;
      const elapsed = now - (Number.isFinite(lastTalk) ? lastTalk : firstObservation);
      const subject = sharing && now >= awaiting && !departing && sharing.consider(world,{
        listener, tie:relationTo(spec,listener), warmth:other.warmth, sociability:p.sociability,
        company:needs.company, stress:body?.stress ?? 0, busy, elapsed, hunger:needs.hunger, likesBooks,
      });
      if (subject) { speak(subject); continue; }
      const news = talk?.news({ listener, time: now, ...(destination && due && !busy && now - lastTalk > 60 && { subject: destination, age: due.seconds }) });
      if (news) {
        if (news.topic === "thanks" && gestureTargets(world,id).includes(handle(listener)))
          add({ verb:"use",params:{thing:handle(listener),action:"nod"},goal:"thanks",drive:"company",finish:true,target:listener });
        speak(news); continue;
      }
      const tie = spec.ties?.find(t => t.other === listener);
      const child = tie && /parent of/i.test(tie.type) && !tie.inward;
      if (missingTool && now - (lent.get(missingTool) ?? -Infinity) > 300 && !(missingTool === "scissors" && child) && !nearTool && !busy && !departing && !requested.has(missingTool) && now >= awaiting && world.nextTo(id, listener))
        speak({ act: "ask", listener, topic: "request", fact: missingTool,
          ...(talk && { expression: { ...(drawing && missingTool === "pencils" && {reason:"draw" as const}),
            ...(cutting && missingTool === "scissors" && {reason:"cut" as const}) } }) });
      else if (departing && !recent.some(r => r.goal === "part" && r.ok)) speak({ act: "part", listener, topic: "leaving" });
      else if (!other.greeted && now - lastTalk > 25 && needs.company > .3) speak({ act: "greet", listener, topic: "hello" });
      else if (!talk && kettle === "hot" && room === "kitchen" && now - lastTalk > 25 && !recent.some(r => r.goal === "tell"))
        speak({ act: "tell", listener, topic: "food", fact: "I made " + p.habit });
      else if (other.greeted && !fresh(asked,listener,now) && (focus
        ? elapsed > 40 + 75 * (1 - p.sociability)
          && needs.company + p.openness * .3 > .7 && !departing && now >= awaiting
        : now - lastTalk > 65 && p.openness > .45 && needs.company > .24))
        speak({ act: "ask", listener, topic: needs.hunger > .4 ? "food" : "wellbeing" });
      else if (other.greeted && now - lastTalk > 75 && needs.tiredness > .65 && !recent.some(r => r.goal === "tell"))
        speak({ act: "tell", listener, topic: "wellbeing", fact: "I'm tired" });
    }
    talk?.address(legal, now);
    const { legal: open, refused } = refusals.open(world, legal);
    const tastes: Record<string, number> = {};
    for (const { goal } of open) tastes[goal] = 2.4 * draw(goal) - 1 + (pace?.taste(goal) ?? 0) + (goal === "work" ? p.diligence - .4 : 0);
    const facts: PersonalFacts = { now, actor: id, role: spec.role ?? "", room, needs, persona: { ...p, habit: p.habit === "milk" ? "wash" : "drink", tastes },
      busy, departing, rates, ...(nearby && { nearby }), projects: [...jobs.keys()], searched: [...searched], ...(missingTool && { missingTool }), waitingReason, options: open.length, ...(refused.length && { refused }), waitingForReply: now < awaiting, inEarshot, ...(intention && { intention }), ...(due && { due }), ...(cue && { cue }), recent, legal: open };
    return JSON.parse(JSON.stringify(facts, (_, v) => typeof v === "number" ? round(v) : v)) as PersonalFacts;
  }
  function remember(world: World, view: WorldView, o: Option, now: number, refusal: string | undefined, active: boolean, patience: number) {
    const ok = refusal === undefined;
    recent.push({ key: actKey(o), goal: o.goal, at: now, ok });
    if (!ok) { refusals.note(world, o, refusal, needs.comfort); if (o.goal === intention?.goal) intention = undefined; return; }
    pace?.remember(o,now);
    sharing?.remember(o,now);
    if (o.params.action === "nod" && o.target) {
      greeted.set(o.target,now);
      lastTalk = now;
      return;
    }
    if (o.speech) {
      const s = o.speech;
      greeted.set(s.listener, now);
      lastTalk = now;
      needs.company = round(needs.company * .52);
      if (s.act === "ask" && s.topic === "request" && s.fact) requested.add(s.fact);
      if (s.act === "ask") { asked.set(s.listener, now); expecting = s.listener; awaiting = now + 15; }
      if (s.act === "offer" && s.fact) promised = { item: s.fact, to: s.listener, until: now + 20 };
    } else if (o.verb !== "wait") {
      if (o.goal.startsWith("visit/")) trip = trip?.option.goal === o.goal && aboard(view.where(id).riding) ? { ...trip, asked: true } : { option: o, to: o.goal.slice(6) };
      if (o.verb === "hand") {
        promised = undefined;
        const tool = o.params.item && loanLabel(o.params.item);
        if (tool) lent.set(tool,now);
      }
      if (o.goal === "budget") inspected = true;
      if (o.verb === "use" && o.goal === "drink") kettle = "hot";
      if (o.goal === "pour") kettle = "poured";
      if (o.goal === "sip") kettle = undefined;
      if (o.verb === "hand" && active) return;
      if (!o.finish || active) {
        current = active ? o.drive : undefined;
        intention = { goal: o.goal, source: actKey(o), since: now, until: now + patience };
      } else { intention = undefined; needs[o.drive] = round(needs[o.drive] * .55); }
    }
  }
  /** The city answers a trip a moment later. A trip that cannot start is refused like any other act. */
  function blocked(world: World, why: string) {
    if (trip && !trip.asked) refusals.note(world, trip.option, why);
    trip = undefined;
  }
  return { observe, remember, blocked, talk, focus, pace,
    expects: (w: World, speaker: string, now:number) => expecting && now < awaiting && w.nameOf(expecting) === speaker, oweItem: (now: number) => !!promised && now < promised.until };
}
