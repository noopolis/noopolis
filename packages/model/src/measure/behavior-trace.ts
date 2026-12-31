import { handlingIndex } from "./handling-rounds.ts";
import { trackBedRises } from "./bed-rises.ts";
import { tripIndex } from "./trip-results.ts";
import { commandHistory } from "./command-history.ts";
import { observationRows as rowsOf } from "./observation-rows.ts";
import { recordPantry } from "./pantry-retrieval.ts";
import { recordedWording } from "./input-wording.ts";
import { observedReflection, observedTiming } from "./decision-pauses.ts";
import { counterNotice } from "../bundles/counter-notice.ts";
import { entrySight } from "./room-crossings.ts";
import { readDeliveryStock } from "./delivery-evidence.ts";
import { declaredMinute, formatClock } from "./trace-clock.ts";
import { spokenWords } from "./conversation-timing.ts";
import { indexHearing } from "./hearing-evidence.ts";
import { readPortableStock } from "./portable-evidence.ts";
import { stockChange } from "./item-follow-through.ts";
import { recordText } from "./text-timing.ts";
import { taskEvent } from "./activity-evidence.ts";
import { renderScreenplay } from "./behavior-screenplay.ts";
import {
  type GoodsChange, type TaskEvent, type TransferEvent, type ActionEvent,
  type BehaviorTrace, type BehaviorTraceInput,
  type MindEvent, type ScreenplaySlice,
  type SenseEvent, type SpeechEvent, type StateEvent,
} from "./behavior-types.ts";

export {
  renderScreenplay, type ActionEvent,
  type BehaviorTrace, type BehaviorTraceInput,
  type MindEvent, type ScreenplaySlice,
  type SenseEvent, type SpeechEvent, type StateEvent,
};

const ROBOTIC = /\b(?:(?:cannot|can['’]t)\s+confirm|without checking|paid by card|scheduled for \d{1,2}:\d{2}|as an ai|language model|simulation|my system prompt)\b/i;
const THOUGHT_LEAK = /\b(?:system\s*[12]|prediction error|allostatic|body budget|semantic memory|prospective intention|belief update|internal family systems|firefighter part|exile part|shadow archetype|persona archetype|counterfactual|bdi model)\b/i;
const CONFLICT = /\b(?:why didn['’]t you tell me|you['’]re hiding|stop lying|unopened|how much did you borrow|who is seba|sick of this|don['’]t lie to me|what are you hiding|shut up)\b/i;
const SEED_DUMP = /\b(?:invoice|madrid|envelope|landlord|borrowed|seba|ram[oó]n|hinges|renault|on hold)\b/i;
const FAILED_RESULT = /^(?:You cannot|You can['’]t|There is no |Nothing like that is held out|Nobody |You need |You do not |You have no |Only staff |Go to |Walk to .+ first|The bathroom door is shut|You are asleep|You are (?:still )?on the move|You are already |You are still walking|You still have unpaid|Store rationing limit|Multiple options here|The moment passed|You already (?:moved on|walked past)|No place or spot|No matching reserv|You can |The .+ can:|The .+ is in the |The .+ does nothing with|The rule .+ keeps you|You aren['’]t carrying |Your basket is empty|Pick items from the aisles|Your account holds only |Say which |Say something:|Say who |Say how much|Name which item|Show an? |Use the checkout till|No such stocked item|Already set aside |Pay at a place)/i;
// Refusals phrased mid-sentence. A result that opens by confirming the act may quote these words freely.
const REFUSED_WITHIN = /\bcan:|\bnot enough\b|\bonly \$|\bcannot\b|\bcouldn['’]t\b|\brefused\b|\bclosed\b|\balready have\b|\bnot here\b|\bnot close enough\b|\baren['’]t carrying\b|\bisn['’]t here\b/i;
const CONFIRMED_RESULT = /^(?:Said aloud|Sent to |Posted on |On the way |Paid \$|Done:|You (?:walk|wait|put|leave|take|hand|hold out|make|unpack|set aside|read|watch|write|close) )/i;
const failedResult = (result: string): boolean => FAILED_RESULT.test(result) || (!CONFIRMED_RESULT.test(result) && REFUSED_WITHIN.test(result));

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const joinList = (v: unknown, sep: string): string => (Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x.trim() : String(x))).filter(Boolean).join(sep) : "");

export { formatClock } from "./trace-clock.ts";

function minuteOf(event: Record<string, unknown>): number | undefined {
  if (finite(event.minute)) return event.minute;
  const m = /^(\d{1,2}):(\d{2})/.exec(str(event.time));
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

function parsePeopleLine(line: string, myRoom: string): { total: number; sameRoomAwake: number; sleepers: number } {
  if (!line || /^none\.?$/i.test(line)) return { total: 0, sameRoomAwake: 0, sleepers: 0 };
  const entries = line.replace(/\.$/, "").split(/,\s*(?=[^,]*@)/).map((s) => s.trim()).filter(Boolean);
  let sleepers = 0, sameRoomAwake = 0;
  for (const entry of entries) {
    if (/\basleep\b/i.test(entry)) { sleepers += 1; continue; }
    if (/\bnext to you\b|\bpassing on\b|\bpassing in\b/i.test(entry)) { sameRoomAwake += 1; continue; }
    const loc = /\((?:[^)]*\b(?:at|sitting at)\s+)([^)]+)\)/i.exec(entry)?.[1]?.toLowerCase() ?? "";
    if (!loc || !myRoom || loc.includes(myRoom.toLowerCase())) sameRoomAwake += 1;
  }
  return { total: entries.length, sameRoomAwake, sleepers };
}

/** Handles (`@name`) of the people a wake text shows asleep. */
const sleepersIn = (peopleLine: string): string[] =>
  peopleLine.split(/,\s*(?=[^,]*@)/).flatMap((entry) => (/\basleep\b/i.test(entry) ? /@([\w-]+)/.exec(entry)?.[1]?.toLowerCase() ?? [] : []));

function parseWakeRoom(text: string): string {
  const m = /You are in [^.,]+(?:\([^)]*\))?,\s*at (?:the )?([^.,\n]+)/i.exec(text);
  return m?.[1]?.trim().toLowerCase() ?? "";
}

/** Compiles raw world + council records into 5 typed streams (`state`, `sense`, `action`, `mind`, `speech`). */
export function buildBehaviorTrace(input: BehaviorTraceInput): BehaviorTrace {
  const step = finite(input.simSecondsPerTick) && input.simSecondsPerTick > 0 ? input.simSecondsPerTick : undefined;
  const rawEvents = [...rowsOf(input.worldEvents)], sessionStarts: number[] = [];
  const history = commandHistory(), handling = handlingIndex(), trips = tripIndex(rawEvents), beds = trackBedRises();
  const parcels = rawEvents.filter(e => e.kind === "delivery-stock");
  const inventory = rawEvents.filter(e => e.kind === "portable-stock");
  const accounts = rawEvents.find(e => e.kind === "opening")?.accounts;
  const reception = indexHearing(rawEvents, step);
  const texts = { textPresentations: [], drafts: [] };
  const tasks: TaskEvent[] = [], transfers: TransferEvent[] = [], stockChanges: GoodsChange[] = [];
  const publicSounds: NonNullable<BehaviorTrace["publicSounds"]> = [];
  const state: StateEvent[] = [], sense: SenseEvent[] = [];
  const action: ActionEvent[] = [], mind: MindEvent[] = [], speech: SpeechEvent[] = [];
  const blankOutputs: NonNullable<BehaviorTrace["blankOutputs"]> = [];

  let day = 0, seconds = 0, seq = 0, firstSec: number | undefined, lastMinute: number | undefined, lastTick: number | undefined, tickBase = 0;
  const agentPlace = new Map<string, string>();
  const agentRoom = new Map<string, string>();
  const agentSpot = new Map<string, string>();
  const agentFirstWake = new Map<string, number>();
  const agentDwell = new Map<string, { t: number; place: string; room: string; spot: string; activity: string }>();
  const lastSense = new Map<string, { sameRoomAwake: number; sleepers: number; peopleLine: string }>();
  const inspectedSections = new Map<string, Set<string>>();
  const lastRoomSpeaker = new Map<string, { agent: string; t: number }>();
  const roomTurnCount = new Map<string, number>();
  // Who has shown any sign of being awake, and who the record shows asleep before that.
  const active = new Set<string>(), asleepAtStart = new Set<string>();

  const closeDwell = (agent: string, now: number, nextPlace: string, nextRoom: string, nextSpot: string, nextAct: string): void => {
    const prev = agentDwell.get(agent);
    if (prev && now > prev.t && (prev.place !== nextPlace || prev.room !== nextRoom || prev.spot !== nextSpot || prev.activity !== nextAct)) {
      state.push({ t: now, clock: formatClock(now), agent, kind: "dwell", place: prev.place, room: prev.room, spot: prev.spot, activity: prev.activity, dwellSec: Math.round(now - prev.t) });
      agentDwell.set(agent, { t: now, place: nextPlace, room: nextRoom, spot: nextSpot, activity: nextAct });
    } else if (!prev || now === prev.t) {
      agentDwell.set(agent, { t: now, place: nextPlace, room: nextRoom, spot: nextSpot, activity: nextAct });
    }
  };
  for (const ev of rawEvents) {
    seq += 1;
    const { priorRefusal, waiting, priorMove } = history(ev, seq, rawEvents[seq - 2]);
    if (ev.kind === "opening") continue; // Accounting snapshot at a synthetic midnight.
    const min = minuteOf(ev);
    if (min !== undefined) {
      if (lastMinute !== undefined && min < lastMinute - 720) day += 86400;
      lastMinute = min;
    }
    const clockBase = min === undefined ? seconds : day + min * 60;
    const tick = finite(ev.tick) ? ev.tick : undefined;
    if (ev.kind === "session" || (tick !== undefined && lastTick !== undefined && tick < lastTick)) sessionStarts.push(seq);
    if (step && tick !== undefined) {
      if (lastTick === undefined) {
        // Clocks report a whole minute. The first event can be several ticks into the recording.
        tickBase = min === undefined ? 0 : clockBase - Math.floor(tick * step / 60) * 60;
        if (tickBase < 0 && min !== undefined) { tickBase += 86400; day += 86400; }
        if (firstSec === undefined) firstSec = tickBase;
      } else if (tick < lastTick) tickBase = Math.max(seconds, clockBase) - tick * step;
      seconds = Math.max(seconds, tickBase + tick * step);
      lastTick = tick;
    } else seconds = Math.max(seconds, clockBase);
    const kind = str(ev.kind), agent = str(ev.agent), clock = formatClock(seconds);
    handling.observe(ev, { agent, seq, t: seconds, clock });
    firstSec ??= seconds;
    const departure = trips.visit(seq, seconds);
    const evPlace = str(ev.place) || agentPlace.get(agent) || "";
    beds.visit(ev, agent, evPlace, seq, seconds, !!departure || (kind === "go" && ev.requested !== true));
    if (kind === "street-sound") publicSounds.push({ agent, t: seconds, seq, clock, place: evPlace, key: str(ev.eventKey), phase: str(ev.phase) });
    const evSpot = str(ev.spot) || agentSpot.get(agent) || "";
    // An encounter on the way happens at its own landing or street, never in the last building's room.
    const evRoom = evPlace.startsWith("passing:") ? evPlace.slice("passing:".length) : str(ev.room) || agentRoom.get(agent) || evSpot || "";
    // The first moment places bodies (who sleeps, who stands where); nobody has moved yet.
    const initial = seconds === firstSec && !active.has(agent);
    if (["wake", "verb", "say", "phone", "used", "home-action", "go", "encounter"].includes(kind)) active.add(agent);

    if (agent && (kind === "home-action" || kind === "task_end" || (kind === "used" && ev.instant !== true && (finite(ev.durationSec) || str(ev.room))))) {
      tasks.push(taskEvent(ev, { agent, place: evPlace, room: evRoom, clock, seq, t: seconds }));
    }
    if (agent && (kind === "bank" || kind === "unpacked")) stockChanges.push(...stockChange(ev, { agent, t: seconds, seq, clock, place: evPlace }));
    if (kind.startsWith("phone-")) recordText(texts, ev, { agent, t: seconds, seq, clock, place: evPlace });
    if (agent && (kind === "hand" || kind === "take" || kind === "leave-item")) {
      transfers.push({ ...(str(ev.pantryTask) && { pantryTask: str(ev.pantryTask) }),
        ...(str(ev.forAgent) && { forAgent: str(ev.forAgent) }), ...(str(ev.itemId) && { itemId: str(ev.itemId) }), kind, agent, t: seconds, seq, clock, place: evPlace, spot: str(ev.spot), item: str(ev.item), ...(str(ev.openingItem) && { openingItem: str(ev.openingItem) }),
        ...(finite(ev.count) && Number.isSafeInteger(ev.count) && ev.count > 0 && { count: ev.count }),
        from: str(ev.from), to: str(ev.to), transferId: str(ev.transferId) });
    }
    if (kind === "arrive" && agent) {
      const p = str(ev.place);
      if (!initial || agentPlace.get(agent) !== p) { agentSpot.delete(agent); agentRoom.delete(agent); }
      agentPlace.set(agent, p);
      lastSense.delete(agent);
      inspectedSections.set(agent, new Set());
      const spot = str(ev.spot), room = str(ev.room) || spot;
      if (spot) agentSpot.set(agent, spot);
      if (room) agentRoom.set(agent, room);
      closeDwell(agent, seconds, p, room, spot, "arrive");
      state.push({ t: seconds, seq, clock, agent, kind: "arrive", place: p, room, spot, activity: "arrive", dwellSec: 0 });
    } else if (kind === "spot" && agent) {
      const p = str(ev.place) || agentPlace.get(agent) || "";
      const s = str(ev.spot) || str(ev.room), room = str(ev.room) || s;
      active.add(agent); lastSense.delete(agent);
      agentPlace.set(agent, p);
      agentSpot.set(agent, s); agentRoom.set(agent, room);
      const seen = inspectedSections.get(agent) ?? new Set<string>();
      seen.add(s.toLowerCase());
      inspectedSections.set(agent, seen);
      closeDwell(agent, seconds, p, room, s, s);
      state.push({ t: seconds, seq, clock, agent, kind: "spot", place: p, room, spot: s, activity: s, dwellSec: 0, ...entrySight(ev.sight), ...(tick !== undefined && { recordedTick: tick }),
        ...(str(ev.aisleTo) && { aisleTo: str(ev.aisleTo), ...(finite(ev.walkSec) && ev.walkSec > 0 && { aisleSec: ev.walkSec }) }),
        ...(finite(ev.durationSec) && ev.durationSec > 0 && { travelSec: ev.durationSec }), ...(initial && { initial }) });
    } else if ((kind === "go" && ev.requested !== true || departure) && agent) {
      const dest = departure ?? str(ev.place);
      const fromPlace = agentPlace.get(agent) || "";
      lastSense.delete(agent);
      agentPlace.set(agent, "transit");
      agentRoom.set(agent, "walking");
      agentSpot.set(agent, "walking");
      closeDwell(agent, seconds, dest, "", "", "go");
      state.push({ t: seconds, seq, clock, agent, kind: "go", place: dest, room: "", spot: "", activity: "go", dwellSec: 0, ...(fromPlace && { from: fromPlace }) });
    } else if (kind === "encounter" && agent) {
      const withAgent = str(ev.with), where = str(ev.where), relation = str(ev.relation);
      agentPlace.set(agent, "passing:" + where);
      agentSpot.set(agent, where);
      agentRoom.set(agent, where);
      state.push({ t: seconds, seq, clock, agent, kind: "encounter", place: "passing:" + where, room: where, spot: where, activity: "encounter", dwellSec: 0, withAgent, where, ...(relation && { relation }) });
    } else if ((kind === "wake-up" || kind === "sleep") && agent) {
      const room = str(ev.room) || "bedroom", spot = str(ev.spot) || room;
      if (!active.has(agent) && (kind === "wake-up" || initial)) asleepAtStart.add(agent);
      if (kind === "wake-up") active.add(agent);
      if (evPlace) agentPlace.set(agent, evPlace);
      agentRoom.set(agent, room);
      agentSpot.set(agent, spot);
      closeDwell(agent, seconds, evPlace, room, spot, kind);
      state.push({ t: seconds, seq, clock, agent, kind, place: evPlace, room, spot, activity: kind, dwellSec: 0, reason: str(ev.reason), ...(kind === "sleep" && initial && { initial }) });
    } else if (kind === "home-action" && agent) {
      const room = str(ev.room) || evRoom, act = str(ev.action) || str(ev.prop) || kind;
      if (evPlace) agentPlace.set(agent, evPlace);
      if (room) { agentRoom.set(agent, room); agentSpot.set(agent, room); }
      closeDwell(agent, seconds, evPlace, room, room, act);
    } else if (kind === "dream" && agent) {
      if (!active.has(agent)) asleepAtStart.add(agent);
      const dream = str(ev.dream), mood = str(ev.mood), kept = ev.remembered === true ? "remembered" : "faded";
      mind.push({ t: seconds, seq, clock, agent, kind: "dream", place: evPlace, winner: mood + "/" + kept, pushesCount: Array.isArray(ev.archetypes) ? ev.archetypes.length : 0, text: dream });
    } else if (kind === "deliberation" && agent) {
      mind.push({
        t: seconds, seq, clock, agent, kind: "deliberation", place: evPlace,
        mode: (str(ev.mode) || "s2").toLowerCase(),
        ...observedReflection(str(ev.mode).toLowerCase(), str(ev.trigger)),
        winner: str(ev.lens) || str(ev.trigger),
        pushesCount: 0,
        surpriseScore: finite(ev.surprise) ? ev.surprise : 0,
        text: str(ev.thought) || str(ev.stance), stance: str(ev.stance),
      });
    } else if (kind === "surprise" && agent) {
      mind.push({
        t: seconds, seq, clock, agent, kind: "surprise", place: evPlace,
        surpriseScore: finite(ev.score) ? ev.score : 0,
        winner: str(ev.category),
        pushesCount: 0,
        text: Array.isArray(ev.reasons) ? joinList(ev.reasons, "; ") : str(ev.reason),
      });
    } else if (kind === "belief_update" && agent) {
      mind.push({ t: seconds, seq, clock, agent, kind: "belief_update", place: evPlace, winner: str(ev.topic), pushesCount: 0, text: str(ev.belief) });
    } else if (kind === "plan_update" && agent) {
      mind.push({
        t: seconds, seq, clock, agent, kind: "plan_update", place: evPlace,
        winner: str(ev.goal),
        pushesCount: Array.isArray(ev.steps) ? ev.steps.length : 0,
        text: Array.isArray(ev.steps) ? joinList(ev.steps, " -> ") : str(ev.text),
      });
    } else if (kind === "interoception" && agent) {
      const summary = str(ev.text) || [
        finite(ev.hunger) ? "hunger=" + ev.hunger.toFixed(2) : "",
        finite(ev.stress) ? "stress=" + ev.stress.toFixed(2) : "",
        finite(ev.fatigue) ? "fatigue=" + ev.fatigue.toFixed(2) : "",
        finite(ev.valence) ? "valence=" + ev.valence.toFixed(2) : "",
      ].filter(Boolean).join(" ");
      mind.push({ t: seconds, seq, clock, agent, kind: "interoception", place: evPlace, winner: str(ev.driver), pushesCount: 0, text: summary });
    } else if (kind === "pantry") {
      mind.push(recordPantry(ev, { t: seconds, seq, clock, agent, place: evPlace }));
    } else if (kind === "wake" && agent) {
      if (!agentFirstWake.has(agent)) agentFirstWake.set(agent, seconds);
      const text = str(ev.text);
      const parsedRoom = parseWakeRoom(text) || evRoom;
      if (parsedRoom) agentRoom.set(agent, parsedRoom);
      const peopleMatch = /^People:\s*(.+)$/m.exec(text)?.[1]?.trim();
      const thingsMatch = /^Things:\s*(.+)$/m.exec(text)?.[1]?.trim();
      const recallMatch = /Comes to mind:\s*([^\n]+)/i.exec(text)?.[1]?.trim() ?? "";
      const prev = lastSense.get(agent);
      const peopleLine = peopleMatch ?? prev?.peopleLine ?? "";
      for (const handle of sleepersIn(peopleLine)) {
        // A handle may be the longer form of an id ("@valeria" for "vale").
        for (const [id, place] of agentPlace) if (place === evPlace && !active.has(id) && handle.startsWith(id)) asleepAtStart.add(id);
      }
      const parsedPeople = parsePeopleLine(peopleLine, parsedRoom);
      lastSense.set(agent, { sameRoomAwake: parsedPeople.sameRoomAwake, sleepers: parsedPeople.sleepers, peopleLine });
      sense.push({
        t: seconds, seq, clock, agent, place: evPlace, room: parsedRoom, ...observedTiming(ev.timing),
        ...(typeof ev.text === "string" && { promptRecorded: true }),
        ...(typeof ev.waitClock === "string" && { waitClock: ev.waitClock }),
        ...(typeof ev.waitTomorrow === "boolean" && { waitTomorrow: ev.waitTomorrow }),
        ...(str(ev.heardApplause) && { heardApplause: str(ev.heardApplause) }),
        ...(Array.isArray(ev.tillNotices) && { tillNotices: ev.tillNotices.map(str).filter(Boolean) }),
        ...(Array.isArray(ev.sightIds) && { sightIds: ev.sightIds.map(str).filter(Boolean) }), ...(Array.isArray(ev.speakingLines) && { speakingLines: ev.speakingLines.map(str).filter(Boolean) }),
        ...(Array.isArray(ev.visibleTasks) && { visibleTasks: ev.visibleTasks.map(str).filter(Boolean) }),
        ...(Array.isArray(ev.heardLines) && { heardLines: ev.heardLines.map(str).filter(Boolean) }),
        ...(finite(ev.beat) && { beat: ev.beat }),
        seenPeopleCount: parsedPeople.total, sameRoomAwake: parsedPeople.sameRoomAwake, sleepersPresent: parsedPeople.sleepers,
        seenThingsCount: thingsMatch ? thingsMatch.split(",").length : 0,
        hasRecall: Boolean(recallMatch), recalledText: recallMatch, hasHeard: /\bsaid:\s*[“"]/i.test(text), text,
      });
      if (recallMatch) mind.push({ t: seconds, seq, clock, agent, kind: "recall", place: evPlace, winner: "", pushesCount: 0, text: recallMatch });
    } else if (kind === "verb" && agent) {
      const verb = waiting !== undefined ? "wait" : str(ev.verb), result = str(ev.result);
      const params = ev.params && typeof ev.params === "object" ? ev.params as Record<string, unknown> : {};
      const item = str(params.item) || str(params.thing), to = str(params.to);
      const reason = verb === "wait" ? waiting || str(params.for) || str(ev.for) || str(ev.reason) || str(params.reason) : "";
      const sec = agentSpot.get(agent) ?? "";
      const seen = inspectedSections.get(agent);
      const inspectedBeforePick = verb !== "take" ? true : Boolean(sec && seen?.has(sec.toLowerCase()));
      action.push({
        t: seconds, seq, clock, agent, verb, place: evPlace, room: evRoom, spot: sec,
        ...(priorRefusal !== undefined && { priorRefusal }), ...(priorMove !== undefined && { priorMove }),
        outcomeSource: typeof ev.ok === "boolean" ? "explicit" : "inferred",
        ok: typeof ev.ok === "boolean" ? ev.ok : verb === "wait" || !failedResult(result), result, item, section: sec, to, amount: 0, inspectedBeforePick,
        ...(waiting !== undefined && { requestedVerb: "go" }), ...(reason && { reason }), ...(verb === "read" && { read: { from: str(params.from), status: str(ev.readStatus), ...(str(ev.readId) && { id: str(ev.readId) }) } }),
        ...(verb === "take" && str(ev.spot) && { pickupPosition: str(ev.spot) }),
        ...(verb === "use" && str(params.action) && { requestedAction: str(params.action) }),
      });
    } else if (kind === "pick" && agent) {
      const sec = str(ev.section);
      const seen = inspectedSections.get(agent);
      action.push({
        t: seconds, seq, clock, agent, verb: "pick", ...entrySight(ev.sight), place: evPlace, room: sec, spot: sec,
        ...(typeof ev.reservationNote === "string" && { reservation: { note: ev.reservationNote, forAgent: str(ev.forAgent) } }),
        ok: true, result: (ev.reserved ? "collected reserved " : "picked ") + str(ev.item), item: str(ev.item), section: sec, to: "",
        amount: finite(ev.price) ? ev.price : 0, inspectedBeforePick: Boolean(sec && seen?.has(sec.toLowerCase())),
      });
    } else if (agent && (kind === "return-item" || kind === "abandon-basket" || kind === "withdraw-offer")) {
      action.push({ t: seconds, seq, clock, agent, verb: kind, ...entrySight(ev.sight), place: evPlace, room: evRoom, spot: evSpot, item: str(ev.item),
        ...(typeof ev.reserved === "boolean" && { reserved: ev.reserved }), ok: true, result: kind, section: evSpot, to: str(ev.to), ...(kind === "withdraw-offer" && { withdrawnOffer: str(ev.transferId) }), amount: 0, inspectedBeforePick: false });
    } else if (kind === "bank" && agent) {
      const actName = str(ev.action), inspected = (inspectedSections.get(agent)?.size ?? 0) > 0;
      action.push({
        t: seconds, seq, clock, agent, verb: "bank", place: evPlace, room: evRoom, spot: evSpot,
        ...(/^pay basket\b/i.test(actName) && { checkout: { ...counterNotice(ev.counter), id: str(ev.payment), method: str(ev.from), party: str(ev.party),
          structured: Array.isArray(ev.goods), priced: ev.basketVersion === 1 || ev.basketVersion === 2, marks: ev.basketVersion === 2 } }),
        ...(ev.to === "person" && /^transfer\b/iu.test(actName) && { transfer: { party: str(ev.party), device: str(ev.thing) } }),
        ok: true, result: actName, item: str(ev.item), section: evSpot, to: str(ev.to),
        amount: finite(ev.sum) ? ev.sum : 0, inspectedBeforePick: inspected,
      });
    } else if (kind === "decided" && agent) {
      mind.push({ t: seconds, seq, clock, agent, kind: "decision", ...(finite(ev.beat) && { beat: ev.beat }), outcome: str(ev.outcome), ...(ev.reconsidered === true && { reconsidered: true }), place: evPlace, winner: "", pushesCount: 0, text: str(ev.text) });
    } else if ((kind === "say" || kind === "phone" || kind === "post") && agent) {
      const text = str(ev.text);
      if (!/[^\s\p{Cc}\p{Cf}]/u.test(text)) {
        blankOutputs.push({ t: seconds, seq, clock, agent, kind, missing: typeof ev.text !== "string" });
        continue;
      }
      const roomKey = [kind, evPlace, evRoom].join("/");
      const prev = lastRoomSpeaker.get(roomKey);
      // Compatibility for custom packs. This is an onset difference, never a verified reply.
      const replyLagSec = kind === "say" && prev && prev.agent !== agent ? seconds - prev.t : -1;
      lastRoomSpeaker.set(roomKey, { agent, t: seconds });
      const turnNo = (roomTurnCount.get(roomKey) ?? 0) + 1;
      roomTurnCount.set(roomKey, turnNo);
      const heard = reception(str(ev.line), agent, text, tick, finite(ev.estimatedSpeechSec) ? ev.estimatedSpeechSec : undefined);
      const sensed = lastSense.get(agent);
      // A prior glance cannot establish intelligibility. A gist records only a voice, even when someone is present.
      const heardHere = heard.heardClear + heard.heardPartial, recorded = str(ev.line) !== "";
      const sameRoomAwake = recorded && !heardHere ? 0 : Math.max(sensed?.sameRoomAwake ?? 0, heardHere);
      const volume = str(ev.volume) || "normal";
      const words = spokenWords(text);
      const firstWake = agentFirstWake.get(agent) ?? seconds;
      speech.push({
        ...declaredMinute(min, ev.time), ...(tick !== undefined && { recordedTick: tick }),
        ...(kind === "say" && recordedWording(text, ev.inputWording)),
        ...(str(ev.zone) && { zone: str(ev.zone) }),
        t: seconds, seq, clock, agent, kind, place: evPlace, room: evRoom, spot: evSpot,
        ...heard, to: str(ev.to),
        ...(kind === "phone" && ev.composed === true && { composed: true }),
        ...(kind === "phone" && str(ev.messageId) && { messageId: str(ev.messageId) }),
        ...(finite(ev.estimatedSpeechSec) && ev.estimatedSpeechSec > 0 && { estimatedSpeechSec: ev.estimatedSpeechSec }),
        ...(finite(ev.endSec) && ev.endSec >= seconds && { endSec: ev.endSec }),
        volume, text, words, sameRoomAwake, isSolo: kind === "say" && volume === "normal" && !heard.hearingUnknown && sameRoomAwake === 0,
        sleepersPresent: sensed?.sleepers ?? 0,
        replyLagSec, sinceFirstWakeSec: Math.round(seconds - firstWake),
        isConflict: CONFLICT.test(text), isRobotic: ROBOTIC.test(text),
        isSeedDump: turnNo <= 2 && SEED_DUMP.test(text),
        hasThoughtLeak: THOUGHT_LEAK.test(text),
      });
    }
  }
  if (finite(input.durationSec) && input.durationSec >= 0) {
    firstSec ??= 0;
    seconds = Math.max(seconds, firstSec + input.durationSec);
  }
  for (const [agent, prev] of agentDwell) {
    if (seconds > prev.t) {
      state.push({ t: seconds, clock: formatClock(seconds), agent, kind: "dwell", place: prev.place, room: prev.room, spot: prev.spot, activity: prev.activity, dwellSec: Math.round(seconds - prev.t) });
    }
  }
  for (const row of rowsOf(input.councils ?? [])) {
    const agent = str(row.agent);
    if (!agent) continue;
    const min = minuteOf(row);
    const t = min !== undefined ? min * 60 : seconds;
    const pushes = Array.isArray(row.pushes) ? row.pushes.length : 0;
    mind.push({ t, clock: formatClock(t), agent, kind: "council", place: str(row.place), winner: str(row.winner), pushesCount: pushes, text: str(row.said) });
  }
  return {
    ...(typeof accounts === "object" && accounts !== null && !Array.isArray(accounts) && { openingAccountIds: Object.keys(accounts).sort() }),
    ...(parcels.length && { openingDeliveries: readDeliveryStock(parcels) }),
    ...(inventory.length && { portableStock: inventory.flatMap(e => readPortableStock(e.items)), laptopStock: inventory.some(e => e.laptops === true),
      sofaBooks: inventory.some(e => e.sofaBooks === true) }),
    publicSounds, tasks, transfers, ...(sessionStarts.length && { sessionStarts }), handlingSteps: handling.evidence, stockChanges, ...texts, ...(input.body && { body: input.body }), startSec: firstSec ?? 0,
    durationSec: firstSec === undefined ? 0 : Math.max(0, seconds - firstSec),
    startClock: firstSec === undefined ? "00:00:00" : formatClock(firstSec),
    endClock: formatClock(seconds),
    ...(step !== undefined && { simSecondsPerTick: step }),
    asleepAtStart: [...asleepAtStart].sort(),
    ...(trips.rows.length && { trips: trips.rows }), ...(beds.rows.length && { bedRises: beds.rows }), state, sense, action, mind, speech, ...(blankOutputs.length && { blankOutputs }),
  };
}
