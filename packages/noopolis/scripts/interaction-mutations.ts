// Repeatable negative controls on a recorded simulation. The original run stays read-only.
import { readAhead } from "./interaction-availability.ts";
import { equivalents, readings } from "./interaction-equivalents.ts";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { addressedDelivery, evaluateBehaviorPack, parseBehaviorPack, type BehaviorTrace } from "@noopolis/model";
import { readBehaviorRun } from "../server/headless-eval.ts";

const pack = parseBehaviorPack(await readFile(new URL("../../registry/evals/cognitive-realism.eval.yaml", import.meta.url), "utf8"));
type Edit = { name: string; gate: string; change: (t: BehaviorTrace) => boolean };
const edits: Edit[] = [
  ...[true, false].map((question): Edit => ({
    name: "drop " + (question ? "question" : "statement"), gate: "prompt-delivery",
    change(t) {
      const d = addressedDelivery(t).find(row => row.status === "presented" && row.question === question);
      if (!d) return false;
      for (const w of t.sense) if (w.agent === d.to && w.heardLines) w.heardLines = w.heardLines.filter(id => id !== d.line);
      return true;
    },
  })),
  ...[true, false].map((drop): Edit => ({
    name: drop ? "remove rendered words" : "substitute rendered words", gate: "prompt-delivery",
    change(t) {
      for (const w of t.sense) {
        for (const id of w.heardLines ?? []) {
          const s = t.speech.find(s => s.line === id && s.heardBy?.[w.agent] === "clear");
          if (!s) continue;
          const quote = "said: “" + s.text + "”";
          if (!w.text.includes(quote)) continue;
          w.text = w.text.replace(quote, drop ? "" : "said: “Unrelated new statement.”");
          return true;
        }
      }
      return false;
    },
  })),
  { name: "text present only in a memory", gate: "text-receipt", change(t) {
    for (const m of t.textPresentations ?? []) {
      if (!m.messageId || m.via !== "prompt") continue;
      const w = t.sense.find(w => w.agent === m.agent && w.t === m.t && (w.seq ?? 0) > m.seq && w.text.includes("“" + m.text + "”"));
      if (!w) continue;
      w.text = w.text.replaceAll("“" + m.text + "”", () => "“A different message.” Earlier someone said “" + m.text + "”");
      return true;
    }
    return false;
  } },
  { name: "misattribute displayed sender", gate: "text-receipt", change(t) {
    const m = t.textPresentations?.find(e => e.via === "prompt" && e.sender && e.messageId);
    if (!m) return false;
    m.sender = "Someone else (@unknown)";
    return true;
  } },
  { name: "send on first keystroke", gate: "text-receipt", change(t) {
    const send = t.speech.find(e => e.kind === "phone" && e.composed);
    const draft = send && t.drafts?.find(d => d.kind === "phone-draft" && d.messageId === send.messageId);
    if (!send || !draft) return false;
    send.t = draft.t;
    return true;
  } },
  { name: "lose a typed message", gate: "text-receipt", change(t) {
    const send = t.speech.find(e => e.kind === "phone" && e.composed);
    if (!send) return false;
    t.speech = t.speech.filter(e => e !== send);
    return true;
  } },
  { name: "orphan a typed message", gate: "text-receipt", change(t) {
    const send = t.speech.find(e => e.kind === "phone" && e.composed);
    if (!send || !t.drafts?.length) return false;
    t.drafts = t.drafts.filter(e => e.messageId !== send.messageId);
    return true;
  } },
  { name: "early text", gate: "text-receipt", change(t) {
    const seen = t.textPresentations?.find(e => e.messageId && t.speech.some(s => s.messageId === e.messageId));
    const sent = seen && t.speech.find(s => s.messageId === seen.messageId);
    if (!seen || !sent) return false;
    seen.t = sent.t - 1;
    return true;
  } },
  { name: "change visible addressee", gate: "prompt-delivery", change(t) {
    for (const w of t.sense) for (const id of w.heardLines ?? []) {
      const label = t.speech.find(s => s.line === id)?.receipts?.[w.agent]?.towardName;
      if (!label || !w.text.includes(" (to " + label + ")")) continue;
      w.text = w.text.replaceAll(" (to " + label + ")", " (to somebody else)");
      return true;
    }
    return false;
  } },
  { name: "append the unheard full line beside a valid partial receipt", gate: "prompt-delivery", change(t) {
    for (const w of t.sense) for (const id of w.heardLines ?? []) {
      const s = t.speech.find(e => e.line === id && e.heardBy?.[w.agent] === "partial");
      const name = s?.receipts?.[w.agent]?.as;
      if (!s || !name || !s.text || t.speech.some(e => e !== s && e.text === s.text && e.agent === s.agent)) continue;
      w.text += "\n" + name + " said: “" + s.text + "”";
      return true;
    }
    return false;
  } },
  { name: "complete a read while asleep", gate: "body-consistency", change(t) {
    const span = t.body?.spans.find(s => s.sleeping && s.end - s.begin > 2);
    const example = t.action.find(a => a.outcomeSource);
    if (!span || !example || t.startSec === undefined || !t.simSecondsPerTick) return false;
    t.action.push({ ...example, verb: "read", agent: span.agent, t: t.startSec + (span.begin + 1) * t.simSecondsPerTick,
      place: span.place, room: span.room, result: "Read the room.", ok: true, outcomeSource: "explicit" });
    return true;
  } },
  { name: "listener asleep inside a complete sentence", gate: "body-consistency", change(t) {
    if (!t.body || t.startSec === undefined || !t.simSecondsPerTick) return false;
    for (const line of t.speech) {
      if (line.kind !== "say" || (line.estimatedSpeechSec ?? 0) <= t.simSecondsPerTick) continue;
      const tick = (line.t - t.startSec) / t.simSecondsPerTick + 1;
      const span = t.body.spans.find(s => line.heardBy?.[s.agent] === "clear" && !s.sleeping && s.begin <= tick && tick < s.end);
      if (!span || !Number.isSafeInteger(tick)) continue;
      const split = [{ ...span, end: tick }, { ...span, begin: tick, end: tick + 1, sleeping: true }, { ...span, begin: tick + 1 }];
      t.body.spans.splice(t.body.spans.indexOf(span), 1, ...split.filter(s => s.begin < s.end));
      return true;
    }
    return false;
  } },
  { name: "add a listener with no body", gate: "missing:actor coverage", change(t) {
    const line = t.speech.find(s => s.kind === "say" && s.heardClear);
    if (!line || !t.body || t.body.spans.some(s => s.agent === "extra-listener")) return false;
    line.heardBy = { ...line.heardBy, "extra-listener": "clear" };
    line.receipts = { ...line.receipts, "extra-listener": {} };
    line.heardClear++;
    return true;
  } },
  { name: "balance a missing frame with an overlap", gate: "missing:actor coverage", change(t) {
    const span = t.body?.spans.find(s => s.end - s.begin > 3);
    if (!span || !t.body) return false;
    // Duplicate the first sample and remove the second. The sum of span lengths doesn't change.
    t.body.spans.splice(t.body.spans.indexOf(span), 1, { ...span, end: span.begin + 1 },
      { ...span, end: span.begin + 1 }, { ...span, begin: span.begin + 2 });
    return true;
  } },
  { name: "read ahead", gate: "body-consistency", change(t) {
    const d = addressedDelivery(t).find(row => row.status === "presented" && row.presentedAfterSec !== null);
    const line = d && t.speech.find(s => s.line === d.line);
    if (!line || !d || d.presentedAfterSec === null) return false;
    readAhead(line, d.to, d.presentedAfterSec);
    return true;
  } },
  { name: "invent successful action", gate: "complete-turn", change(t) {
    const d = t.mind.find(m => m.kind === "decision" && m.outcome === "wait");
    if (!d) return false;
    d.outcome = "acted";
    return true;
  } },
  { name: "abort before prompt", gate: "complete-turn", change(t) {
    const d = t.mind.find(m => m.kind === "decision");
    if (!d) return false;
    t.mind.push({ ...d, outcome: "error", text: "", beat: -1, seq: Number.MAX_SAFE_INTEGER });
    return true;
  } },
  { name: "lose decision", gate: "complete-turn", change(t) {
    const d = t.mind.find(m => m.kind === "decision");
    if (!d) return false;
    t.mind = t.mind.filter(m => m !== d);
    return true;
  } },
  { name: "lose stock during unpacking", gate: "task-boundaries", change(t) {
    const addition = t.mind.find(m => m.addition?.taskId)?.addition;
    if (!addition) return false;
    addition.count++;
    return true;
  } },
  { name: "erase a task ending", gate: "task-boundaries", change(t) {
    const done = t.tasks?.find(e => e.kind === "completed" && e.t < (t.startSec ?? 0) + t.durationSec);
    if (!done || !t.tasks) return false;
    t.tasks = t.tasks.filter(e => e !== done);
    return true;
  } },
  { name: "erase both task boundaries", gate: "missing:task boundaries", change(t) {
    const id = t.body?.spans.find(s => s.taskId && t.tasks?.some(e => e.taskId === s.taskId && e.kind === "completed"))?.taskId;
    if (!id || !t.tasks) return false;
    t.tasks = t.tasks.filter(e => e.taskId !== id);
    return true;
  } },
  { name: "freeze after progress", gate: "missing:progress after prolonged stop", change(t) {
    if (!t.body || !t.simSecondsPerTick) return false;
    const step = t.simSecondsPerTick, start = t.startSec ?? 0;
    const end = t.durationSec / step;
    const walking = t.body.spans.find(s => s.advancing && s.end - s.begin > 1 &&
      end - s.begin > Math.ceil(120 / step) + 3 && t.state.some(e => e.agent === s.agent && e.kind === "go" && e.t <= start + s.begin * step));
    if (!walking) return false;
    const tick = walking.begin + 1, who = walking.agent;
    t.state = t.state.filter(e => e.agent !== who || e.t < start + tick * step);
    t.body.spans = t.body.spans.filter(s => s.agent !== who || s.begin < tick);
    walking.end = tick;
    t.body.spans.push({ ...walking, begin: tick, end, advancing: false, stationary: true, navigation: "crowded" });
    return true;
  } },
  { name: "move without any travel frames", gate: "missing:travel depiction", change(t) {
    for (const go of t.state) {
      if (go.kind !== "go" || !go.from || !go.place || go.from === go.place) continue;
      const next = t.state.find(e => e.agent === go.agent && e.t > go.t && (e.kind === "go" || e.kind === "arrive"));
      const step = t.simSecondsPerTick ?? 1;
      if (!next || next.kind !== "arrive" || next.place !== go.place || next.t - go.t <= step) continue;
      const from = (go.t - (t.startSec ?? 0)) / step, to = from + (next.t - go.t) / step;
      const spans = t.body?.spans.filter(s => s.agent === go.agent && s.begin < to && s.end > from && s.activity === "walking");
      if (!spans?.length || spans.some(s => s.begin < from || s.end > to)) continue;
      for (const s of spans) { s.activity = ""; s.place = go.from; }
      return true;
    }
    return false;
  } },
  { name: "expose the next line before receipt without listing its ID", gate: "prompt-delivery", change(t) {
    for (const line of t.speech) {
      if (!line.line || !line.to || !line.seq || (line.estimatedSpeechSec ?? 0) <= 1 || line.heardBy?.[line.to] !== "clear") continue;
      const as = line.receipts?.[line.to]?.as;
      const prompt = t.sense.find(w => w.agent === line.to && w.heardLines?.includes(line.line ?? ""));
      if (!as || !prompt || !line.text || t.speech.some(s => s !== line && s.agent === line.agent && s.text === line.text)) continue;
      t.sense.push({ ...prompt, heardLines: [], t: line.t, seq: line.seq + 0.5, clock: line.clock, text: as + " said: “" + line.text + "”" });
      t.sense.sort((a, b) => a.t - b.t || (a.seq ?? 0) - (b.seq ?? 0));
      return true;
    }
    return false;
  } },
  ...(["spot", "sleep"] as const).map(kind => ({ name: (kind === "spot" ? "move away" : "sleep") + " between an offer and its receipt", gate: "physical-transfer", change(t: BehaviorTrace) {
    for (const offer of t.transfers ?? []) {
      if (offer.kind !== "hand" || !offer.transferId) continue;
      const take = t.transfers?.find(e => e.transferId === offer.transferId && e.kind === "take" && e.t > offer.t);
      if (!take) continue;
      t.state.push({ kind, t: offer.t, clock: offer.clock, seq: offer.seq + 0.5, agent: take.agent,
        place: offer.place, room: "hall", spot: "hall", dwellSec: 0, activity: "" });
      t.state.sort((a, b) => a.t - b.t || (a.seq ?? 0) - (b.seq ?? 0));
      return true;
    }
    return false;
  } })),
  { name: "relocate a deposit and receipt to a different home room", gate: "body-consistency", change(t) {
    for (const drop of t.transfers ?? []) {
      if (drop.kind !== "leave-item" || !drop.transferId || !drop.spot || drop.itemId?.startsWith("placed/")) continue;
      const take = t.transfers?.find(e => e.transferId === drop.transferId && e.kind === "take" && !e.from);
      if (!take || t.state.some(s => s.agent === take.agent && s.t === take.t && (s.seq ?? 0) > take.seq)) continue;
      const tick = (take.t - (t.startSec ?? 0)) / (t.simSecondsPerTick ?? 1);
      const span = t.body?.spans.find(s => s.agent === take.agent && s.begin <= tick && tick < s.end);
      const area = span?.zone ?? span?.room;
      if (area !== "kitchen" && area !== "living room") continue;
      drop.spot = take.spot = area === "kitchen" ? "doorway" : "table";
      return true;
    }
    return false;
  } },
  { name: "remove giver at direct receipt", gate: "body-consistency", change(t) {
    const take = t.transfers?.find(e => e.kind === "take" && e.from && e.place && !t.state.some(s =>
      s.agent === e.from && s.t === e.t && ["go", "arrive", "spot", "sleep"].includes(s.kind)));
    if (!take || !t.body) return false;
    const tick = (take.t - (t.startSec ?? 0)) / (t.simSecondsPerTick ?? 1);
    const span = t.body.spans.find(s => s.agent === take.from && s.begin <= tick && tick < s.end);
    if (!span || span.place !== take.place) return false;
    const changed = [{ ...span, end: tick }, { ...span, begin: tick, end: tick + 1, place: "elsewhere" }, { ...span, begin: tick + 1 }];
    t.body.spans.splice(t.body.spans.indexOf(span), 1, ...changed.filter(s => s.begin < s.end));
    return true;
  } },
  { name: "sleep through task", gate: "task-boundaries", change(t) {
    const body = t.body?.spans.find(s => s.taskId && !s.sleeping);
    if (!body) return false;
    body.sleeping = true;
    return true;
  } },
  { name: "stay home after arrival", gate: "body-consistency", change(t) {
    const arrival = t.state.find(e => e.kind === "arrive" && t.state.some(p => p.agent === e.agent && p.kind === "go" && p.t < e.t)
      && !t.state.some(p => p.agent === e.agent && p.t === e.t && (p.seq ?? 0) > (e.seq ?? 0) && p.kind === "spot"));
    if (!arrival) return false;
    const tick = (arrival.t - (t.startSec ?? 0)) / (t.simSecondsPerTick ?? 1);
    const body = t.body?.spans.find(s => s.agent === arrival.agent && s.begin <= tick && s.end > tick);
    if (!body) return false;
    body.place = "other-building";
    return true;
  } },
  { name: "ignore a changed destination", gate: "body-consistency", change(t) {
    const go = t.state.find((e, i) => {
      if (e.kind !== "go" || !e.place) return false;
      const next = t.state.slice(i + 1).find(p => p.agent === e.agent && (p.kind === "go" || p.kind === "arrive"));
      return next?.kind === "arrive" && next.place === e.place;
    });
    if (!go) return false;
    go.place = "another destination";
    return true;
  } },
  { name: "overcharge basket", gate: "checkout", change(t) {
    const payment = t.action.find(a => a.checkout && a.amount > 0 && t.action.some(p => p.verb === "pick" && p.agent === a.agent));
    if (!payment) return false;
    payment.amount *= 10;
    return true;
  } },
  { name: "double-charge basket", gate: "checkout", change(t) {
    const payment = t.action.find(a => a.checkout?.id && a.amount > 0);
    if (!payment) return false;
    t.action.splice(t.action.indexOf(payment) + 1, 0, { ...payment });
    return true;
  } },
  { name: "swap paid item", gate: "checkout", change(t) {
    const purchase = t.stockChanges?.find(g => g.kind === "purchased" && g.source === "ledger");
    if (!purchase) return false;
    purchase.item += " (swapped)";
    return true;
  } },
  { name: "lose checkout payment", gate: "checkout", change(t) {
    const payment = t.action.find(a => a.verb === "bank" && /^pay basket\b/i.test(a.result));
    if (!payment) return false;
    payment.amount = 0;
    return true;
  } },
  { name: "swap charged recipient", gate: "checkout", change(t) {
    const purchase = t.stockChanges?.find(g => g.kind === "purchased" && g.forAgent
      && t.action.some(a => a.seq === g.seq && a.checkout?.marks));
    if (!purchase) return false;
    purchase.forAgent = "another person";
    return true;
  } },
  { name: "relabel both sides of a delivery", gate: "physical-transfer", change(t) {
    if (!t.openingDeliveries) return false;
    const take = t.transfers?.find(e => e.kind === "take" && e.forAgent && e.transferId);
    const source = take && t.transfers?.find(s => s.kind !== "take" && s.transferId === take.transferId);
    if (!source || !take) return false;
    source.forAgent = take.forAgent = "another person";
    return true;
  } },
  { name: "charge a meal twice", gate: "task-boundaries", change(t) {
    const row = t.mind.find(m => m.winner === "pantry-consumed" && m.portion?.taskId
      && t.tasks?.some(s => s.taskId === m.portion?.taskId && s.kind === "start" && /^eat\b/.test(s.label)));
    if (!row) return false;
    t.mind.splice(t.mind.indexOf(row), 0, { ...row });
    return true;
  } },
  { name: "negative prepared balance", gate: "task-boundaries", change(t) {
    const row = t.mind.find(m => m.winner === "pantry-prepared" && m.portion?.taskId);
    if (!row?.portion) return false;
    row.portion.remaining = -1;
    return true;
  } },
  { name: "lose reserved ingredient", gate: "task-boundaries", change(t) {
    const row = t.mind.find(m => m.winner === "pantry-consumed" && m.portion?.taskId
      && t.tasks?.some(s => s.taskId === m.portion?.taskId && s.kind === "start" && s.ingredient));
    if (!row) return false;
    t.mind.splice(t.mind.indexOf(row), 1);
    return true;
  } },
  { name: "remove a tool used later", gate: "physical-transfer", change(t) {
    const id = t.tasks?.find(e => e.toolId)?.toolId;
    if (!id || !t.portableStock?.some(item => item.id === id)) return false;
    t.portableStock = t.portableStock.filter(item => item.id !== id);
    return true;
  } },
  { name: "change initial tool location", gate: "physical-transfer", change(t) {
    const take = t.transfers?.find(e => e.openingItem);
    const tool = take && t.portableStock?.find(item => item.id === take.openingItem);
    if (!tool) return false;
    tool.place = "another home";
    return true;
  } },
  { name: "speech in a different work area", gate: "body-consistency", change(t) {
    const line = t.speech.find(s => s.kind === "say" && s.zone && !t.state.some(e =>
      e.t === s.t && e.agent === s.agent && ["spot", "go", "arrive", "sleep"].includes(e.kind))
      && t.body?.spans.some(b => b.agent === s.agent && b.zone && b.room === s.room
        && b.begin <= (s.t - (t.startSec ?? 0)) / (t.simSecondsPerTick ?? 1)
        && b.end > (s.t - (t.startSec ?? 0)) / (t.simSecondsPerTick ?? 1)));
    if (!line) return false;
    line.zone = "another work area";
    return true;
  } },
  { name: "change received object", gate: "physical-transfer", change(t) {
    const take = t.transfers?.find(e => e.kind === "take" && e.transferId);
    if (!take) return false;
    take.item = "different object";
    return true;
  } },
];
const paths = process.argv.slice(2);
if (!paths.length) throw Error("Usage: pnpm eval:mutations RUN [RUN ...]");
let tried = 0, caught = 0, comparable = 0, unchanged = 0;
for (const path of paths) {
  const { trace } = await readBehaviorRun(path);
  const original = evaluateBehaviorPack(pack, trace);
  const outcomes = edits.map(({ name, gate, change }) => {
    const result = original.results.find(r => r.id === gate);
    const missing = gate.startsWith("missing:") ? gate.slice(8) : undefined;
    if (missing ? original.missingEvidence.includes(missing) : result?.status !== "pass") return { name, gate, status: "no clean comparison" };
    const copy = structuredClone(trace);
    if (!change(copy)) return { name, gate, status: "no opportunity" };
    tried++;
    const report = evaluateBehaviorPack(pack, copy);
    const detected = !report.passed && (missing ? report.missingEvidence.includes(missing) : report.failedGates.includes(gate));
    if (detected) caught++;
    return { name, gate, status: detected ? "detected" : "missed" };
  });
  const harmless = equivalents.map(({ name, change }) => {
    const copy = structuredClone(trace);
    if (!change(copy)) return { name, status: "no opportunity" };
    comparable++;
    const same = readings(evaluateBehaviorPack(pack, copy)) === readings(original);
    if (same) unchanged++;
    return { name, status: same ? "unchanged" : "changed" };
  });
  process.stdout.write(JSON.stringify({ run: basename(path), clean: original.passed, missing: original.missingEvidence, outcomes, harmless }) + "\n");
}
process.stdout.write(JSON.stringify({ tried, caught, comparable, unchanged }) + "\n");
if (!tried || caught !== tried || unchanged !== comparable) process.exitCode = 1;
