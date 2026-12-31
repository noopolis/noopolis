import { taskNotice } from "./society-task-state.ts";
import { shelfRecall } from "./society-shelf-recall.ts";
import { handoffRecall } from "./society-handoff-recall.ts";
import { purchaseRecall } from "./society-purchase-recall.ts";
import { recentCustomers } from "./society-counter-memory.ts";
import { earlierText } from "./society-earlier-text.ts";
import { earlierExchange, ownQuestion } from "./society-earlier-exchange.ts";
import { TEXT_ONLY } from "./society-phone.ts";
import { clockTime, spotDistance, reachOf, type Volume } from "@noopolis/model";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { isGroceryItem, walkingSecondsLeft } from "./society-home-rooms.ts";
import type { HeardLine, World, WorldEntry } from "./society-world.ts";

const agreement = /\b(?:I['’]ll|we['’]ll|I(?: am|['’]m) going to|agreed|promise|deal|I won['’]t|we won['’]t|let['’]s)\b/i;
const ago = (minute: number, then: number) => (minute - then + 1440) % 1440;

/** Preserve unit prices on one's own receipt. A basket can include supplies
 * for multiple homes. Only the buyer knows what they paid at this point. */
function shoppingReceipt(e: WorldEntry): string {
  const fallback = () => String(e.item || "shopping").slice(0, 215);
  if (!Array.isArray(e.goods) || !e.goods.length) return fallback();
  const lines: string[] = [];
  let total = 0;
  for (const g of e.goods as unknown[]) {
    if (!g || typeof g !== "object" || !("label" in g) || typeof g.label !== "string"
        || !("unitPrice" in g) || typeof g.unitPrice !== "number" || !Number.isSafeInteger(g.unitPrice) || g.unitPrice <= 0
        || !("count" in g) || typeof g.count !== "number" || !Number.isSafeInteger(g.count) || g.count <= 0) return fallback();
    const note = "note" in g && typeof g.note === "string" && g.note ? " (" + g.note + ")" : "";
    total += g.unitPrice * g.count;
    lines.push((g.count === 1 ? "" : g.count + "x ") + g.label + note + " $" + g.unitPrice + (g.count === 1 ? "" : " each"));
  }
  if (total !== e.sum) return fallback();
  let text = "";
  for (const line of lines) {
    if (text.length + line.length > 358) return text ? text + " …" : fallback();
    text += (text ? ", " : "") + line;
  }
  return text;
}

/** A short literal record of one's own choices. Never infer an agreement from somebody else's speech. */
function episodicNote(world: World, e: WorldEntry): string {
  const where = typeof e.place === "string" ? world.places.get(e.place)?.name : undefined;
  const at = where ? " at " + where : "";
  switch (e.kind) {
    case "leave-item": return "left " + String(e.item) + at + (e.spot ? " (" + String(e.spot) + ")" : "");
    case "take": return "took " + String(e.item) + (e.pantryTask ? " from the pantry" : typeof e.from === "string" ? " from " + world.nameOf(e.from) : at);
    case "hand": {
      const receipt = world.record.findLast(r => r.kind === "take" && r.from === e.agent && r.transferId && r.transferId === e.transferId);
      const receiver = typeof e.to === "string" ? world.nameOf(e.to) : "";
      if (receipt) return receiver + " took " + String(e.item) + " from you";
      const pending = world.offers.some(o => o.transferId && o.transferId === e.transferId);
      return "offered " + String(e.item) + " to " + receiver + (pending ? " (still held out)" : " (not taken)");
    }
    case "verb": {
      if (e.ok !== false || typeof e.result !== "string") return "";
      const params = e.params && typeof e.params === "object" ? e.params as Record<string, unknown> : {};
      const what = String(params.item ?? params.thing ?? params.to ?? "").slice(0, 45);
      if (e.verb === "take" && what) return "couldn't get " + what + at + ". " + e.result.slice(0, 90);
      return "unsuccessful " + String(e.verb) + " " + what + " — " + e.result.slice(0, 90);
    }
    case "bank": return /^pay basket\b/i.test(String(e.action))
      ? "paid" + (typeof e.sum === "number" ? " $" + e.sum : "") + " for " + shoppingReceipt(e) + at : "";
    case "unpacked": {
      const goods = Array.isArray(e.goods) ? (e.goods as unknown[]).flatMap(g =>
        g && typeof g === "object" && "label" in g && typeof g.label === "string" ? [g.label] : []) : [];
      return goods.length ? "put away " + goods.join(", ").slice(0, 140) + at : "";
    }
    case "poured": return "poured " + String(e.item) + at;
    case "phone-presented": return typeof e.from === "string" ? "saw text from " + world.nameOf(e.from) + " “" + String(e.text).slice(0, 120) + "”" + TEXT_ONLY : "";
    case "phone-cancel": return typeof e.to === "string" ? "did not send the text to " + world.nameOf(e.to) : "";
    case "phone": return typeof e.to === "string" ? "texted " + world.nameOf(e.to) + " “" + String(e.text).slice(0, 120) + "”" + TEXT_ONLY : "";
    case "arrive": return e.tick > 0 ? "arrived" + at : "";
    case "task_end": return e.status === "completed" && /wipe groceries|unpack|cook|make |wash hands/.test(String(e.action))
      ? "finished " + String(e.action) + at : "";
    default: return "";
  }
}

/** Remember only speech already heard clearly and presented. A voice in passing does not prove a joint trip. */
function conversations(world: World, id: string, minute: number, errand: boolean, presenting: readonly HeardLine[], remarks: readonly string[]) {
  const known = world.of(id).heard.filter(e => e.read && e.band === "clear" && ago(minute, e.minute) <= (errand && e.called ? 180 : 60));
  const replies = known.filter(e => e.called && ago(minute, e.minute) > 0
    && (agreement.test(e.text) || /\b(?:no|don['’]t|won['’]t|instead|anyway|still|already|please|remember|forget)\b/i.test(e.text))).slice(-2);
  const visited = new Map<string, number>(), encounters: { text: string; line?: HeardLine }[] = [];
  const current = world.placeOf(id)?.id;
  for (const e of known.slice().reverse()) {
    const passing = e.place.startsWith("passing:");
    if (!e.speaker || (!passing && (!e.called || e.place === current))) continue;
    const at = passing ? "on the " + e.place.slice(8) : world.places.get(e.place)?.name;
    const pair = e.speaker + "|" + e.place, count = visited.get(pair) ?? 0;
    // The final line of a visit is often a goodbye. Keep the preceding exchange during an errand.
    if (!at || count >= (errand && !passing ? 2 : 1)) continue;
    visited.set(pair, count + 1);
    const shown = replies.includes(e) ? "" : e.text.slice(0, errand ? 180 : 105);
    const text = clockTime(e.minute) + " you heard " + e.speaker + (passing ? " " : " at ") + at
      + (shown ? " say “" + shown + "”" : "");
    // Keep the original selection and order. A location-only reminder or
    // shortened quote cannot support a second pairing.
    encounters.push({ text, ...(!passing && shown && shown === e.text && { line: e }) });
    if (encounters.length === (errand ? 6 : 4)) break;
  }
  const linked = earlierExchange(world.of(id), replies, world.seconds(), presenting);
  const included = new Set<string>();
  function pair(quote: string, line?: HeardLine) {
    if (line && quote.endsWith("“" + line.text + "”")) quote += shelfRecall(world, id, line, minute);
    const question = line && ownQuestion(world, id, line);
    if (!question || included.has(question.note) || linked.includes(question.note)
      || remarks.some(r => r.includes("“" + question.text + "”"))) return [quote];
    included.add(question.note);
    return [question.note, quote];
  }
  const paired = replies.flatMap(e => pair(clockTime(e.minute) + " " + (e.speaker ?? e.who)
    + " said to you “" + e.text.slice(0, 145) + "”", e));
  return [...(linked ? [linked] : []), ...paired, ...encounters.reverse().flatMap(e => pair(e.text, e.line))];
}

/** Re-anchor across long pauses, changes of room, and compressed model history. Common to both clients.
 * Reserve space for receipts and subsequent actions. Many small actions can intervene before a planned
 * dropoff. Neither paying for goods nor mentioning a delivery confirms receipt. */
export function recentExperience(world: World, id: string, minute: number, presenting: readonly HeardLine[] = [], news: readonly string[] = []) {
  const physical: string[] = [], remarks: string[] = [], errands: string[] = [];
  const record = world.record, place = world.placeOf(id);
  const errand = (place?.kind === "shop" && !world.isStaff(id, place)) || world.of(id).items.some(isGroceryItem);
  const messages: string[] = [], routines = new Map<string, string>();
  const personal: string[] = [], pending = [...news];
  const tick = world.currentTick(), step = world.secondsPerTick();
  let purchases = 0, handled = 0, completed = 0;
  for (let i = record.length - 1; i >= 0; i--) {
    const e = record[i];
    if (!e || e.kind === "session" || ago(minute, e.minute) > 180) break;
    if (e.agent !== id || (e.kind === "phone-presented" && e.via === "prompt" && e.minute === minute && e.tick === world.currentTick())) continue;
    // A short personal reminder survives a change of room or five intervening
    // actions. An aborted routine or another person's trip leaves no such cue.
    if (e.kind === "task_end" && e.status === "completed" && typeof e.action === "string"
        && /^(brush teeth|wash face|take shower|eat)$/.test(e.action)) {
      // A completed serving can matter when a housemate returns. It says
      // nothing about hunger now or whether another serving is warranted.
      const eating = e.action === "eat";
      if (ago(minute, e.minute) <= (eating ? 60 : 30) && !routines.has(e.action)
          && !news.some(n => n.startsWith("Finished: " + e.action + " at the "))) {
        routines.set(e.action, e.time + " you finished " + (eating ? "eating" : e.action));
      }
      continue;
    }
    if (errand && e.kind === "phone-presented") {
      if (messages.length < 2) messages.push(e.time + " " + episodicNote(world, e));
      continue;
    }
    const receipt = e.kind === "bank" && /^pay basket\b/i.test(String(e.action));
    const handling = ["leave-item", "unpacked", "take", "hand"].includes(e.kind)
      || (e.kind === "task_end" && e.action === "wipe groceries" && e.status === "completed");
    if ((receipt && purchases < 2) || (handling && handled < 4)) {
      const detail = episodicNote(world, e);
      if (detail) {
        errands.push(e.time + " " + detail);
        if (receipt) purchases++;
        else handled++;
        continue;
      }
    }
    if (ago(minute, e.minute) > 60 || handling || receipt) continue;
    // Old intentions and recent outcomes belong in event order, even
    // within a minute. Do not evict a receipt or turn an interrupted
    // activity into a success. The current result is already in the news.
    if (e.kind === "task_end" && e.status === "completed" && typeof e.action === "string" && completed < 2) {
      const age = tick !== undefined && step !== undefined && step > 0 ? (tick - e.tick) * step : ago(minute, e.minute) * 60;
      if (age >= 0 && age <= 300) {
        completed++;
        const shown = typeof e.prop === "string" ? pending.indexOf(taskNotice("Finished", e.action, e.prop)) : -1;
        if (shown >= 0) pending.splice(shown, 1);
        else {
          const place = typeof e.place === "string" ? world.places.get(e.place)?.name : undefined;
          const label = (e.action === "open" || e.action === "close") && e.prop ? e.action + " " + String(e.prop) : e.action;
          personal.push(e.time + " you completed “" + label + "”" + (place ? " at " + place : ""));
        }
        continue;
      }
    }
    if (physical.length < 5) {
      const text = episodicNote(world, e);
      if (text) physical.push(e.time + " " + text);
    }
    if (e.kind === "say" && typeof e.text === "string" && agreement.test(e.text) && remarks.length < 2) {
      const line = e.time + " you said “" + e.text.slice(0, 145) + "”";
      remarks.push(line);
      personal.push(line);
    }
  }
  const earlier = earlierText(record, id, world.of(id).said.at(-1), world.seconds());
  if (earlier) {
    const quote = earlier.time + " " + episodicNote(world, earlier);
    if (!messages.includes(quote) && !physical.includes(quote)) messages.push(quote);
  }
  const past = [...physical.reverse(), ...recentCustomers(world, id, minute), ...[...routines.values()].reverse(), ...errands.reverse(), ...personal.reverse(), ...conversations(world, id, minute, errand, presenting, remarks), ...messages.reverse()].join(" | ");
  const remembered = (errand && purchaseRecall(world, id, past, minute)) || handoffRecall(world, id, minute, past);
  return remembered ? past + (past ? " | " : "") + remembered : past;
}

/** What the speaker can estimate by distance. Do not reveal the identities or hearing of
 * people behind walls, the hearing mask or whether a listener paid attention. */
function audibleRange(world: World, id: string, volume: Volume) {
  const place = world.placeOf(id);
  const near: string[] = [], far: string[] = [];
  if (place) {
    const reach = reachOf(volume, 1, place.setup.quiet);
    for (const other of world.state.keys()) {
      if (id === other || !world.inSight(id, other) || world.sleeping(other)) continue;
      const close = place.kind === "home" && volume === "normal" ? world.roomOf(id) === world.roomOf(other)
        : spotDistance(world.earshot(id), world.earshot(other)) <= reach;
      (close ? near : far).push(world.nameOf(other));
    }
  } else for (const other of world.passingNear(id)) {
    if (world.sleeping(other.id)) continue;
    ((other.distanceM ?? 1) <= reachOf(volume, 1, 0.85) ? near : far).push(world.nameOf(other.id));
  }
  return { near, far };
}

export function speechFeedback(world: World, id: string, volume: Volume) {
  const { near, far } = audibleRange(world, id, volume);
  if (!near.length && !far.length) return "Said aloud. Nobody awake in sight.";
  return "Said aloud." + (near.length ? " Within earshot: " + near.join(", ") + "." : "")
    + (far.length ? " Farther away: " + far.join(", ") + ". Your words might not carry that far." : "");
}

/** Reorient a one-action decision after older memories and other
 * people's speech. Use the same ordinary visible range as feedback.
 * No hidden listener, future arrival or exact end of speech is shown. */
export function decisionSituation(world: World, spec: AgentMindSpec) {
  const place = world.placeOf(spec.id), spot = world.of(spec.id).spot ?? world.roomOf(spec.id);
  const { near } = audibleRange(world, spec.id, "normal");
  const voices = world.speech.inProgress(spec.id).length;
  const location = place ? [place.name, spot].filter(Boolean).join(" / ") : "outside";
  return [
    "Now at " + location + ".",
    near.length ? "Awake and in sight within speaking range: " + near.join(", ") + "."
      : "No one awake in sight within speaking range. Distant contacts need a message.",
    voices ? (voices > 1 ? "Voices overlap." : "Someone is still talking.") + " You can wait to listen, interject briefly, or carry on." : "",
  ].filter(Boolean).join(" ");
}

/** Estimates an ordinary conversational range from visible geometry. It reveals no listener's private hearing data. */
export function physicalContext(world: World, id: string, view: WorldView) {
  const here = view.where(id);
  if (here.moving) {
    const target = here.to && world.places.get(here.to)?.name;
    return "Already walking" + (target ? " to " + target : "") + ". A pause in conversation lets the trip continue. Choose go only to change route.";
  }
  const place = world.placeOf(id);
  if (!place) return "";
  const spot = world.of(id).spot ?? world.roomOf(id);
  const remaining = walkingSecondsLeft(world, id);
  const hot = place.kind === "home" && world.zoneOf(id) === "kitchen" && world.homeProps.kettleNote(place.id, world.homeMinute())
    ? world.homeProps.drink(place.id) : undefined;
  const { near, far } = audibleRange(world, id, "normal");
  return [
    remaining ? "Walking into the " + spot + ". About " + Math.ceil(remaining) + "s before you can reach things or move on." : spot ? "Here: " + spot + "." : "",
    world.roomOf(id) === "open room" ? "The kitchen, bed and living area share one open room. You can see and talk across it. Walk to the same area to pass something." : "",
    ...(place?.kind === "home" && world.zoneOf(id) === "kitchen" && world.of(id).items.some(isGroceryItem)
      ? [world.propContext(id).marked ? "Unpack groceries keeps packages marked for others in your hands. Unpack all groceries puts even those in this pantry."
        : "Unpacking puts all groceries in your hands into this pantry. You can leave individual items on the table first."] : []),
    hot ? "There is " + (hot === "hot water" ? hot : "hot " + hot) + " in the kettle. To pass someone a cup, use kettle / pour cup first. Only a filled cup in your hands can be handed over." : "",
    far.length ? "Farther away: " + far.join(", ") + ". Too far for ordinary talk. Move closer or call out with volume set to shout if needed." : "",
    near.length ? "In talking range: " + near.join(", ") + "." : "No awake person within ordinary talking range.",
  ].filter(Boolean).join(" ");
}

/** Report plans and actual trips side by side. A trip that really happened early can satisfy a later reminder.
 * Only a matching departure followed by arrival counts. Initial placement and rerouting do not. */
export function visitPlan(world: World, spec: AgentMindSpec, view: WorldView) {
  const plan = [...spec.day ?? []].sort((a, b) => a.at - b.at);
  const reached = new Map<number, string>();
  const visits: WorldEntry[] = [];
  if (!plan.length) return { reached, cue: "" };
  for (let i = world.record.length - 1; i >= 0; --i) {
    const e = world.record[i];
    if (!e || e.minute > view.minute || e.kind === "session") break;
    if (e.agent === spec.id && (e.kind === "go" || e.kind === "arrive")) visits.push(e);
  }
  let departed: WorldEntry | undefined;
  for (const e of visits.reverse()) {
    if (e.kind === "go") { departed = e; continue; }
    if (departed && departed.place === e.place) {
      const minute = departed.minute;
      const leg = plan.filter(l => l.to === e.place && !reached.has(l.at) && Math.abs(l.at - minute) <= 60)
        .sort((a, b) => Math.abs(a.at - minute) - Math.abs(b.at - minute))[0];
      if (leg) reached.set(leg.at, e.time);
    }
    departed = undefined;
  }
  const stops = plan.filter(l => Math.abs(l.at - view.minute) <= 60).map(l => {
    const name = world.places.get(l.to)?.name ?? l.to;
    const actual = reached.get(l.at);
    const status = actual ? "already reached at " + actual : view.where(spec.id).to === l.to ? "on the way" : "planned";
    return clockTime(l.at) + " " + name + " (" + status + ")";
  });
  return { reached, cue: stops.length ? "Your itinerary, subject to change. " + stops.join(" → ") + "." : "" };
}
