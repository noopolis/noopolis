import { checkpoint, sections } from "./personal-checkpoint.ts";
import { sipGap } from "./personal-sips.ts";
import { personalDay } from "./personal-day.ts";
import { dayWork, lifeMind, type LifeRecord } from "./personal-life.ts";
import { stoveOptions } from "./personal-pan.ts";
import { kitchenAttention } from "./personal-kitchen.ts";
import { personalCalls, responses } from "./personal-calls.ts";
import { returnTrip } from "./personal-return.ts";
import { workEquipment } from "./society-work-equipment.ts";
import { projectClauses } from "./personal-projects.ts";
import { alreadyAsked, hearing, seenReply } from "./personal-hearing.ts";
import { loanLabel, missingSupply, personalItem, requestedItem } from "./personal-loans.ts";
import { gestureTargets } from "./society-gesture.ts";
import { canPrepare } from "./society-servings.ts";
import { inReach, localDuties, mealAtHand, readyDrink, surroundings } from "./personal-surroundings.ts";
import { relationTo } from "./personal-expression.ts";
import { waitingFor, waitsWithAnAct } from "./personal-waiting.ts";
import { moments } from "./personal-moments.ts";
import { openWants, postponed } from "./personal-wants.ts";
import { subjects } from "./personal-subjects.ts";
import { activity, wanted, places, travelOptions, disposition } from "./personal-activities.ts";
import { reachCup, isHotDrink } from "./society-cup.ts";
import { morning, washTime } from "./personal-pace.ts";
import { matchHomeProp } from "./society-home-rooms.ts";
import { attention } from "./personal-attention.ts";
import { conversation, conversationTopic } from "./personal-conversation.ts";
import { cardboardSupply, DRAWING_PAPER, packageLabel } from "@noopolis/model";
import { hash, type AgentMindSpec, type WorldView } from "./society-bodies.ts";
import { firstNeeds, interests, rhythms, snapshotNeeds, workLength } from "./personal-interests.ts";
import { deriveHabitProfile } from "./society-sleep.ts";
import { handsFull } from "./society-carrying.ts";
import { aboard } from "./society-transit.ts";
import type { BodyBudget } from "./society-interoception.ts";
import type { World } from "./society-world.ts";
import { refusedActs } from "./personal-refusals.ts";
import { topicOf } from "./personal-speech.ts";
import { answerCue, giver, reachableOffers } from "./personal-answers.ts";
import { talkWorld } from "./personal-talk-world.ts";
import type { VoiceSheet } from "./personal-talk-voice.ts";
import type { HeardTalk } from "./personal-talk.ts";
import { actKey, advanceNeeds, type Drive, type Intention, type Option, type PersonalFacts, type Speech, type TalkConfig } from "./personal-choice.ts";
const unit = (key: string) => hash(key) / 4294967296;
const round = (x: number) => Math.round(x * 1e6) / 1e6;
export { inReach } from "./personal-surroundings.ts";
/** Personal history lives in this closure. Nothing here observes another person's private state. */
export function personalMemory(spec: AgentMindSpec, seed: string, personal = false, project?: string, record?: LifeRecord, talkConfig?: TalkConfig, voices?: readonly VoiceSheet[], exact = true, homes: ReadonlyMap<string, string> = new Map()) {
  const kitchen=personal ? kitchenAttention(spec.id) : undefined, listening=personal ? hearing() : undefined;
  const sharing=personal ? subjects(spec.id) : undefined, talk=personal ? conversation(spec) : undefined;
  const { id } = spec, p = disposition(spec, seed), profile = [spec.role, ...spec.traits ?? [], id].join("/");
  const draw = (tag: string) => unit(seed + "/" + profile + "/" + tag);
  const chat = personal ? talkWorld(spec, talkConfig, draw, undefined, voices) : undefined;
  const calls = personal ? personalCalls(spec, (w, text) => w.changes.talk.includes("spoken forms") && !!chat?.hears(text)) : undefined;
  const habits = deriveHabitProfile(spec,seed), pace = personal ? morning(seed,id,p) : undefined;
  const day=personal ? personalDay(spec,p,habits,draw,exact) : undefined;
  const focus = personal ? attention(p.sociability, draw) : undefined;
  const own = record && lifeMind(spec.id, record, draw);
  const needed = personalItem(spec.goal), jobs = interests(spec, record?.level === 2 ? dayWork(record.life).join("+") || "none" : project), rates = snapshotNeeds(rhythms(p, draw));
  const modelMaking = projectClauses(spec).some(c=>c.modelMaking);
  const refusals = refusedActs(id), ownWants = personal ? openWants(id, p, draw) : undefined, ownMoments = personal ? moments(spec, p, draw, homes, chat?.sheet?.moments ? chat : undefined) : undefined;
  let approach: { option: Option; at: number } | undefined, mealtime: boolean | undefined;
  let trip: { option: Option; to: string; asked?: boolean } | undefined;
  const recent: PersonalFacts["recent"][number][] = [];
  const greeted = new Map<string, number>(), asked = new Map<string, number>();
  let intention: Intention | undefined, previous: number | undefined, current: Drive | undefined;
  let needs = firstNeeds(p, draw, pace);
  let lastCue: string | undefined, expecting: string | undefined, inquiry: Speech | undefined;
  const lent = new Map<string, number>();
  let kettle: "hot" | "poured" | undefined, inspected = false;
  const searched = new Set<string>(), requested = new Set<string>();
  let firstObservation = Infinity, awaiting = 0, lastTalk = -Infinity;
  let promised: { item: string; to: string; until: number } | undefined;
  const fresh = (map: Map<string, number>, who: string, now: number) => now - (map.get(who) ?? -Infinity) < 1800;
  const seenAtHome = new Set<string>();
  function nextSip(world: World) {
    const cup = world.of(id).openCup;
    const gap=cup && world.changes.sips ? sipGap(seed+"/"+id,cup,world.activeTasks.get(id),p.diligence) : pace?.sipInterval;
    return pace && cup && gap!==undefined && world.seconds() - cup.at >= gap
      && reachCup(cup,world.placeOf(id)?.id,world.zoneOf(id),world.activeTasks.get(id)) ? cup : undefined;
  }
  function observe(world: World, view: WorldView, body: BodyBudget | undefined): PersonalFacts {
    const me = world.of(id), now = world.seconds(), busy = world.activeTasks.has(id), kept = world.changes.wants ? ownWants : undefined, moment = world.changes.moments ? ownMoments : undefined;
    if (approach && world.zoneOf(id) === "bathroom") {
      recent.push({ key: actKey(approach.option), goal: approach.option.goal, at: approach.at, ok: true });
      approach = undefined;
    }
    const initial = previous === undefined || firstObservation === now && recent.length === 0;
    pace?.update(now,busy);
    if (talk && promised && (!world.nextTo(id,promised.to) || promised.until < now)) promised = undefined;
    const place = world.placeOf(id), room = world.zoneOf(id) ?? me.spot ?? "";
    needs = advanceNeeds(needs, now - (previous ?? now), current, rates, world.changes.exact);
    previous = now;
    firstObservation = Math.min(firstObservation, now);
    if (body) {
      needs.hunger = initial && body.history ? body.hunger : Math.max(needs.hunger, body.hunger);
      needs.tiredness = initial && body.history ? body.fatigue : Math.max(needs.tiredness, body.fatigue);
      needs.comfort = Math.max(needs.comfort, body.stress, world.changes.rules>=13 && pace ? 0 : body.hydration);
    }
    snapshotNeeds(needs);
    if (world.changes.rules>=16) day?.history.listen(world,needs);
    if (!busy && current) { current = undefined; intention = undefined; }
    if (intention && intention.until <= now) intention = undefined;
    while (recent.length && now - recent[0]!.at > 480) recent.shift();
    const menu = world.targets(id), fields = menu.fields, handle = (who: string) => "@" + world.handles.get(who);
    const inEarshot = [...world.handles.keys()].filter(who => inReach(world, id, who) && fields["say.to"]?.includes(handle(who))).map(other => {
      const tie = spec.ties?.find(t => t.other === other), familiar = !!tie || !!spec.knows?.includes(other);
      const warmth = tie?.strength !== undefined ? tie.strength / 5 : familiar ? .55 : .05;
      return { id: other, familiar, warmth, greeted: focus ? focus.met(other) || world.changes.rules>=16 && !!day?.history.met(world,other) : fresh(greeted, other, now) };
    });
    const carried = (label: RegExp) => me.items.some(i => label.test(i.label));
    const here = world.propContext(id);
    if (modelMaking && here.cardboard.length) jobs.set("cut","personal goal");
    const nearby = pace ? surroundings(world,id) : undefined;
    const plate = nearby && mealAtHand(nearby);
    const drink = nearby && readyDrink(nearby,p.habit);
    const taste=(goal:string)=>pace?.taste(goal,world.changes.free || world.changes.rules>=14 && !!day?.recover(world,goal)) ?? 0;
    const likesBooks = jobs.has("read") || taste("read") > 0;
    const prepared = plate && (needs.hunger > .22 || recent.some(a => a.ok && a.key.startsWith("use/") && (a.goal === "meal" || a.goal === "eat")));
    const sharedMeal = listening?.meal(me,inEarshot,world.nameOf,now);
    if (talk && expecting && seenReply(me,expecting,awaiting-15,now,inquiry)) awaiting = 0;
    lastCue = undefined;
    const chatting = world.changes.talk.includes("talk") ? chat : undefined;
    let heardTalk: HeardTalk | undefined;
    const preference = (goal:string) => 2.4 * draw(goal) - 1 + taste(goal);
    const casual = jobs.get("drawing")==="my equipment" && !here.drawing.length && intention?.goal!=="tools" && !kept?.wants("drawing");
    const drawing = jobs.has("drawing") && (!casual || !pace?.otherPastime(menu.dependent?.["use.action"]?.options ?? {},preference))
      && (menu.dependent?.["use.action"]?.options.pencils?.includes("draw") || me.items.some(i=>DRAWING_PAPER.test(i.label)) || !!here.paper.length);
    const cutting = jobs.has("cut") && (spec.age ?? 18) >= 13;
    const missingTool = missingSupply(!!drawing, cutting, needed, label =>
      (label === "pencils" && !!here.drawing.length) || (label === "scissors" && !!here.scissors)
      || me.items.some(i=>loanLabel(i.label) === label));
    const supply = (item: string) => !!missingTool && loanLabel(item) === missingTool;
    const nearTool = fields["take.item"]?.find(supply);
    if (place?.id === spec.home && room && !nearTool && missingTool) searched.add(missingTool + "/" + room);
    talk?.notice(world, fields["take.item"] ?? [], room);
    let question = "", requestedTool: string | undefined, cue: PersonalFacts["cue"];
    const call=world.changes.rules>=8 ? calls?.listen(world,inEarshot) : undefined;
    moment?.notice(world, now);
    for (const line of me.heard) {
      if (call) break;
      if (line.read || (line.untilSec ?? now) > now) continue;
      line.read = true;
      if (line.toward && line.band === "clear") kept?.overhears(requestedItem(line.text), inEarshot.find(x => world.nameOf(x.id) === line.speaker)?.id, now);
      if (!line.called || line.toward || line.band !== "clear" || now - (line.untilSec ?? now) > 40) continue;
      const who = inEarshot.find(x => world.nameOf(x.id) === line.speaker);
      if (!who) continue;
      if (!talk || expecting === who.id) awaiting = 0;
      const told = { line: line.line, text: line.text, from: who.id, at: line.untilSec ?? now };
      if (chatting?.memory.hear(told, now)) { heardTalk = told; break; }
      const asks = chatting?.asksFor(line.text), topic = asks ? "request" : chatting?.greets(line.text) ? "hello" : chatting?.thanks(line.text) ? undefined : talk ? conversationTopic(line.text) : topicOf(line.text);
      if (topic === "hello") chatting?.heardHello(who.id, now);
      if (listening?.acknowledged(line,now)) continue;
      if (!topic || topic === "hello" && (focus ? fresh(greeted, who.id, now) : who.greeted)) continue;
      if (topic === "request" || topic === "hello" || line.text.includes("?") || topic === "leaving") {
        requestedTool = asks ?? requestedItem(line.text);
        const request = topic === "request" && me.items.find(x => x.kind !== "money" && requestedTool === loanLabel(x.label));
        question = lastCue = line.text;
        cue = { ...(focus && { delay: focus.delay(line, world.activeTasks.get(id)) }), source: line.line, speaker: who.id, topic, ...(request && { request: packageLabel(request) }) };
        break;
      }
    }
    const waitingReason = waitingFor(place, { busy, listening: now < awaiting, post: !!place && (world.isStaff(id, place) || !!spec.stationary) });
    const legal: Option[] = [{ verb: "wait", params: waitingReason === "short rest" ? {} : { for: waitingReason }, drive: "tiredness", goal: "pause", finish: true }];
    const add = (o: Option) => {
      if (o.session?.open || !menu.unavailable?.includes(o.verb)) legal.push(o);
    };
    const worded = (s: Speech) => chatting?.worded(s, question) ?? s;
    const speak = (s: Speech, basis?: Option["basis"]) => !(talk && alreadyAsked(me,s,now)) && add({ verb: "say", params: { to: handle(s.listener) }, goal: s.act, drive: "company", finish: true,
      speech: talk ? worded({ ...s, expression: talk.expression(world,s,requestedTool) }) : s, ...(basis && { basis }) });
    const canGive = giver(world, id, menu, handle);
    const { destination, due, ride, ways } = travelOptions(world,view,spec,fields,kept?.ready(now));
    kept?.update(now, due, me.heard, text => chat?.postpones(text) || postponed(text));
    if (trip && place?.id === trip.to) trip = undefined;
    const departing = refusals.open(world, ways).legal.length > 0;
    const washing = washTime(habits,view.minute);
    const cup = nextSip(world);
    if (cup && menu.dependent?.["use.action"]?.options[cup.label]?.includes("drink")) add({verb:"use",params:{thing:cup.label,action:"drink"},goal:"sip",drive:"comfort",finish:true,motive:"my unfinished drink"});
    const wants = (goal: string) => {
      if (pace) {
        if (goal === "meal" && plate) return false;
        if (me.openCup && ["drink","pour","sip"].includes(goal)) return false;
        if (goal === "drink" && drink) return false;
        if (goal === "pour" && drink && !kettle) return !handsFull(me);
        if (goal === "eat" && prepared) return true;
        if (goal === "wash" && (needs.comfort < (washing ? .38 : .68) || pace.seen.has("take shower"))) return false;
        if (goal === "read") return place?.kind === "home" && room !== "bathroom" && here.books.some(book => me.items.some(i => i.id === book.id))
          && (jobs.has(goal) || taste(goal) > -.25);
        if (goal === "watch" && taste(goal) < -.8) return false;
      }
      return wanted(goal,p.habit,needs,jobs,{drawing:!!drawing,cutting,inspected,kettle,carried,full:handsFull(me),thirst:body?.hydration});
    };
    const motive = (goal: string) => goal === "pour" || goal === "sip" ? "finish my drink" : jobs.get(goal);
    const stop = trip && aboard(ride) && !trip.asked ? world.places.get(trip.to)?.name : undefined;
    if (trip && stop) add({ ...trip.option, params: { to: stop }, motive: "my stop" });
    const task = world.activeTasks.get(id);
    const switchToFood = pace && task && ["read","watch","look outside","rest"].includes(task.action)
      && needs.hunger > (sharedMeal ? .3 : .62) && !departing;
    if ((!busy || departing || switchToFood) && (!ride || aboard(ride))) {
      for (const way of ways) add(way);
      if (nearby && !busy) for (const duty of localDuties(nearby,room,fields["go.to"] ?? [],menu.dependent?.["use.action"]?.options ?? {},recent,!!spec.stationary)) add(duty);
      if (!switchToFood && !spec.stationary && place?.kind === "home") for (const to of fields["go.to"] ?? []) {
        // A familiar work surface is a place to look. Nobody can see through a wall.
        if (to === "kitchen" && place.id === spec.home && !nearTool && ((missingTool && (drawing || cutting) && !searched.has(missingTool + "/" + to))
          || (cutting && here.scissors && !recent.some(r => r.goal === "cut")))) {
          add({ verb: "go", params: { to }, goal: missingTool ? "tools" : "cut", drive: "duty", finish: false, motive: "look at the work table" });
        }
        if (room === "bathroom" && to === "living room" && !recent.some(r => r.goal === "leave bathroom" && r.ok))
          add({ verb: "go", params: { to }, goal: "leave bathroom", drive: "comfort", finish: true, motive: "finished washing" });
        if (pace && to === "living room" && place.id === spec.home && !me.openCup && !kettle) {
          for (const goal of seenAtHome) if (wants(goal) && !recent.some(r => r.ok && r.goal===goal))
            add({verb:"go",params:{to},goal,drive:"curiosity",finish:false});
        }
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
        if (switchToFood && goal !== "eat") continue;
        if (pace && action === "take shower" && !washing) continue;
        if (pace && place?.id === spec.home && room === "living room" && (goal==="watch" || goal==="look outside")) seenAtHome.add(goal);
        if (nearby) {
          if (canPrepare(world,id,action) === false) continue;
          if (nearby.seats.some(s => s.thing === thing && !s.free && !s.takenBy?.includes(id) && (thing !== "table" || action === "eat"))) continue;
          if (action === "get snack" && plate) continue;
        }
        if (world.changes.rules<9 && !wants(goal)) continue;
        const prop = pace && place?.kind === "home" && matchHomeProp(room,thing,action,here);
        const left = prop && prop.ok && pace && (world.changes.rules>=8 || ["read","watch","rest"].includes(action)) && world.workProgress.remaining({
          agent:id,place:place!.id,room:world.roomOf(id) ?? room,prop:prop.prop,action,...workEquipment(here,prop,thing)},now);
        if (!left && !wants(goal)) continue;
        if (!left && recent.some(r => r.ok && r.goal === goal && r.key.startsWith("use/") && now-r.at < 360 && !(prepared && action === "eat" && r.key.includes("get snack")))) continue;
        const why = left ? "resume my "+action : prepared && action === "eat" ? "prepared " + plate!.item : motive(goal);
        const use: Option = { verb: "use", params: { thing, action }, goal, drive, requiresSec, finish: true, ...(why && { motive: why }) };
        if (pace && action === "drink" && isHotDrink(thing)) {
          use.session = {action,durationSec:requiresSec,elapsedSec:0,sips:pace.sips};
        } else if (left) {
          use.requiresSec = left;
        } else if (pace && place?.kind === "home") {
          const session = prop && prop.ok && pace.length(use,prop.durationSec,initial && !world.changes.burn);
          if (session) { use.session = session; use.requiresSec = session.durationSec; }
        } else workLength(use, p, actions, (due?.seconds ?? 86400) / 60);
        add(use);
      }
      if (!switchToFood) for (const item of fields["take.item"] ?? []) {
        const material = cutting && here.scissors && !here.cardboard.length && cardboardSupply(item);
        if ((supply(item) || material) && !handsFull(me)) add({ verb: "take", params: { item }, goal: "tools", drive: "duty", finish: true, motive: "needed for my work" });
      }
    }
    if (!switchToFood && (!ride || aboard(ride))) for (const offer of reachableOffers(world,id,busy && !departing))
      if (fields["take.item"]?.includes(packageLabel(offer.item)))
        add({ verb: "take", params: { item: packageLabel(offer.item) }, goal: "accept", drive: "duty", finish: true, basis: "offer", ...(talk && { target: offer.from }) });
    if (promised && promised.until > now && canGive(promised.item, promised.to)) add({ verb: "hand", params: { item: promised.item, to: handle(promised.to) },
      goal: "give", drive: "duty", finish: true, basis: "request" });
    // The day owns my meals. Between them nobody calls out for food.
    const chatContext = () => ({ world, minute: view.minute, needs: world.changes.free && mealtime === false ? { ...needs, hunger: Math.min(needs.hunger, .3) } : needs, persona: p, thirst: body?.hydration ?? 0, busy, near: inEarshot, destination, dueSec: due?.seconds, tells: own?.tells,
      ingredient: (taskId?: string) => talk?.ingredient(taskId), handle, rooms: fields["go.to"] ?? [] });
    if (call) {
      const near=inEarshot.some(n=>n.id===call.speaker);
      responses(world,id,call,fields["go.to"] ?? [],near,add);
      const item=call.item && me.items.find(i=>i.kind!=="money" && loanLabel(i.label)===call.item);
      if (near && item && canGive(packageLabel(item),call.speaker))
        add({verb:"hand",params:{item:packageLabel(item),to:handle(call.speaker)},target:call.speaker,goal:"give",drive:"duty",finish:true,basis:"request"});
    } else if (heardTalk && chatting) {
      chatting.options(chatContext(), now, heardTalk, add);
    } else if (cue) {
      answerCue(cue, { world, id, question, destination, needs, likesBooks, departing, conversing: !!talk, ingredient: taskId => talk?.ingredient(taskId), handle, canGive, add, speak });
    } else { if (chatting && now >= awaiting && !departing) chatting.options(chatContext(), now, undefined, add);
    for (const other of inEarshot) {
      const listener = other.id;
      if ((!other.familiar || other.warmth < .4) && !(world.changes.delivery && talk?.thankWho(now)===listener)) continue;
      const elapsed = now - (Number.isFinite(lastTalk) ? lastTalk : firstObservation);
      if (!chatting && sharedMeal?.speaker===listener && needs.hunger>.3 && now-sharedMeal.at<25 && !departing && now>=awaiting
          && !legal.some(o=>o.goal==="meal" || o.goal==="eat")) {
        speak({act:"ask",listener,topic:"food",expression:{mealSource:sharedMeal.source}});
        continue;
      }
      const subject = sharing && !chatting && now >= awaiting && !departing && sharing.consider(world,{
        listener, tie:relationTo(spec,listener), warmth:other.warmth, sociability:p.sociability,
        company:needs.company, stress:body?.stress ?? 0, busy, elapsed, hunger:needs.hunger, likesBooks,
      });
      if (subject) { speak(subject); continue; }
      const news = talk?.news({ listener, time: now, ...(destination && due && !busy && now - lastTalk > 60 && { subject: destination, age: due.seconds }) });
      if (news && (!chatting || news.topic === "thanks")) {
        if (news.topic === "thanks" && gestureTargets(world,id).includes(handle(listener)))
          add({ verb:"use",params:{thing:handle(listener),action:"nod"},goal:"thanks",drive:"company",finish:true,target:listener });
        speak(news.topic === "thanks" ? { ...news, ...chatting?.wording("thank", listener) } : news); continue;
      }
      const tie = spec.ties?.find(t => t.other === listener);
      const child = tie && /parent of/i.test(tie.type) && !tie.inward;
      if (missingTool && now - (lent.get(missingTool) ?? -Infinity) > 300 && !(missingTool === "scissors" && child) && !nearTool && !busy && !departing && (kept ? kept.mayAsk(missingTool, listener, now) : !requested.has(missingTool)) && now >= awaiting && world.nextTo(id, listener))
        speak({ act: "ask", listener, topic: "request", fact: missingTool,
          ...(talk && { expression: { ...(drawing && missingTool === "pencils" && {reason:"draw" as const}),
            ...(cutting && missingTool === "scissors" && {reason:"cut" as const}) } }) });
      else if (moment?.owns(listener)) continue;
      else if (departing && !recent.some(r => r.goal === "part" && r.ok)) speak({ act: "part", listener, topic: "leaving" });
      else if (!other.greeted && now - lastTalk > 25 && needs.company > .3 && (!chatting || world.changes.rules>=16 || chatting.mayGreet(listener, now))) speak({ act: "greet", listener, topic: "hello", ...chatting?.wording("greet", listener) });
      else if (!talk && kettle === "hot" && room === "kitchen" && now - lastTalk > 25 && !recent.some(r => r.goal === "tell"))
        speak({ act: "tell", listener, topic: "food", fact: "I made " + p.habit });
      else if (!chatting && other.greeted && !fresh(asked,listener,now) && (focus
        ? elapsed > 40 + 75 * (1 - p.sociability)
          && needs.company + p.openness * .3 > .7 && !departing && now >= awaiting
        : now - lastTalk > 65 && p.openness > .45 && needs.company > .24))
        speak({ act: "ask", listener, topic: needs.hunger > .4 ? "food" : "wellbeing" });
      else if (!chatting && other.greeted && now - lastTalk > 75 && needs.tiredness > .65 && !recent.some(r => r.goal === "tell"))
        speak({ act: "tell", listener, topic: "wellbeing", fact: "I'm tired" });
    } }
    const stove=pace && stoveOptions(world,spec,menu.dependent?.["use.action"]?.options.stove ?? [],fields["go.to"] ?? [],add);
    const kitchenCue=kitchen?.listen(world,kettle==="hot" || intention?.goal==="drink",!!kettle || p.habit==="milk",fields["go.to"] ?? [],add);
    const back=world.changes.rules>=8 && pace && !busy && returnTrip(world,id,fields["go.to"] ?? [],p.diligence); if (back) add(back);
    const awaited = !!nearby?.guests.some(g => g.at === "checkout");
    const life = own && !ride ? own.choices(world, task, { now, minute: view.minute, room, exits: fields["go.to"] ?? [], uses: menu.dependent?.["use.action"]?.options ?? {}, near: inEarshot.map(x => x.id), phone: carried(/^phone$/i), busy, departing, due: due?.seconds, awaited, offered: goal => legal.some(o => o.goal === goal) }, nearby?.seats, add) : undefined;
    const today=day?.options({world,view,menu,legal,add,canGive,needs,body,inEarshot,departing,heard:moment?.orders(),awaited:awaited || now<awaiting,worried:!!life?.mind,
      plate:!!plate,smell:!!stove?.smell,cook:jobs.has("meal"),due,initial,seats:nearby?.seats,likes:wants,...(record?.level===2 && {wish:life?.known.rest})});
    kept?.options({ now, room, home: place?.id === spec.home, exits: fields["go.to"] ?? [], missing: missingTool, near: !!nearTool, busy, departing, legal, add, world, inEarshot, handle, canGive });
    chatting?.follow(legal, now, room, fields["go.to"] ?? [], place?.id === spec.home);
    mealtime = today?.meal ? today.meal.appetite : undefined;
    talk?.address(legal, now);
    if (!call) moment?.options({ world, now, near: inEarshot, needs, room, exits: fields["go.to"] ?? [], departing, busy, due: due?.seconds, missing: today?.errand?.unavailable?.at(-1), drink: drink?.item, order: today?.order, legal, add, handle });
    const { legal: open, refused } = refusals.open(world, legal); if (world.changes.waiting) waitsWithAnAct(open);
    const tastes: Record<string, number> = {}, want = kept?.facts(now, missingTool);
    // To look after the own post is a duty. Nobody has a taste for it or against it.
    for (const { goal } of open) tastes[goal] = (goal === "post" ? 0 : preference(goal)) + (goal === "work" ? p.diligence - .4 : 0);
    const facts: PersonalFacts = { now, actor: id, role: spec.role ?? "", room, needs, persona: { ...p, habit: p.habit === "milk" ? "wash" : "drink", tastes },
      busy, departing, rates, ...(life && { life }), ...today, ...(stove && {stove}), ...(kitchenCue && {kitchenCue}), ...(call && {call}), ...(cup && { cup:{ left:cup.left, last:cup.at } }),
      ...(switchToFood && { competingWith:task.action }), ...(sharedMeal && {sharedMeal}), ...(nearby && { nearby }), projects: [...jobs.keys()], searched: [...searched], ...(missingTool && { missingTool }), ...(want && { want }), waitingReason, options: open.length, ...(refused.length && { refused }), waitingForReply: now < awaiting, inEarshot, ...(intention && { intention }), ...(due && { due }), ...(cue && { cue }), recent, legal: open };
    return JSON.parse(JSON.stringify(facts, (_, v) => typeof v === "number" ? round(v) : v)) as PersonalFacts;
  }
  function remember(world: World, view: WorldView, o: Option, now: number, refusal: string | undefined, active: boolean, patience: number) {
    const ok = refusal === undefined;
    if (ok && o.verb === "go" && o.params.to === "bathroom") approach = { option:o, at:now };
    else recent.push({ key: actKey(o), goal: o.goal, at: now, ok });
    if (ok && world.changes.wants) ownWants?.remember(o, now);
    const moment = ok && world.changes.moments && ownMoments?.remember(o, now);
    if (!ok) { day?.failed(o); refusals.note(world, o, refusal, needs.comfort); if (o.goal === intention?.goal) intention = undefined; return; }
    if (o.goal === "eat") pace?.update(now,false);
    day?.remember(world,o,now);
    pace?.remember(o,now);
    calls?.remember(o,now);
    sharing?.remember(o,now);
    own?.remember(o,now,active);
    listening?.remember(o,now,lastCue);
    if (world.changes.talk.includes("talk")) chat?.applied(o, o.speech ? world.of(id).said.at(-1)?.text : undefined, now);
    if (o.params.action === "nod" && o.target) {
      greeted.set(o.target,now);
      lastTalk = now;
      return;
    }
    if (o.speech) {
      const s = o.speech;
      greeted.set(s.listener, now);
      lastTalk = now;
      needs.company = round(needs.company * (moment && s.topic === "till" ? .92 : .52));
      if (s.act === "ask" && s.topic === "request" && s.fact) requested.add(s.fact);
      if (s.act === "ask") { asked.set(s.listener, now); expecting = s.listener; inquiry=s; awaiting = now + 15; }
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
      if (o.verb === "use" && o.goal === "pour") kettle = "poured";
      if (o.goal === "sip") kettle = undefined;
      if ((o.verb === "hand" || o.goal === "sip" && !o.session) && active) return;
      if (!o.finish || active) {
        current = active ? o.drive : undefined;
        intention = { goal: o.goal, source: actKey(o), since: now, until: now + patience };
      } else { intention = undefined; needs[o.drive] = round(needs[o.drive] * .55); }
    }
  }
  /** The city answers a trip a moment later. A trip that cannot start is refused like any other act. */
  function blocked(world: World, why: string) {
    if (why.startsWith("go: The bathroom door is shut.")) {
      if (approach) {
        const { option, at } = approach;
        recent.push({ key:actKey(option), goal:option.goal, at, ok:false });
        refusals.note(world,option,why.slice(4),needs.comfort);
        if (intention?.goal === option.goal) intention = undefined;
        approach = undefined;
      }
      return;
    }
    if (trip && !trip.asked) refusals.note(world, trip.option, why);
    trip = undefined;
  }
  return { observe, clock:sections({local:checkpoint({recent,greeted,asked,requested,seenAtHome,lent,searched,jobs},()=>({needs,previous,current,firstObservation,awaiting,lastTalk,expecting,inquiry,mealtime,intention,promised,lastCue,inspected,kettle,approach,trip}),state=>{({needs,previous,current,firstObservation,awaiting,lastTalk,expecting,inquiry,mealtime,intention,promised,lastCue,inspected,kettle,approach,trip}=state);}), pace:pace?.clock,focus:focus?.clock,day:day?.clock,own:own?.clock,talk:chat?.clock,conversation:talk?.clock,sharing:sharing?.clock,hearing:listening?.clock,refused:refusals.clock,calls:calls?.clock,wants:ownWants?.clock,moments:ownMoments?.clock}), remember, blocked, stirs: day?.stirs, serves: day?.waits, kitchen, calls, talk, focus, pace, nextSip, own,
    see: (w: World, now: number, visible: readonly string[]) => { if (w.changes.talk.includes("talk")) chat?.see(now, w.placeOf(id)?.id, visible, w.changes.talk, () => w.workInSight(id).entries); },
    chat, moments: ownMoments,
    hearsTalk: (w: World, text: string) => !!chat && w.changes.talk.includes("talk") && chat.hears(text),
    expects: (w: World, speaker: string, now:number) => expecting && now < awaiting && w.nameOf(expecting) === speaker, oweItem: (now: number) => !!promised && now < promised.until };
}
