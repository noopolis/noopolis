import { formatClock, requiresBothHands, type BehaviorTrace } from "@noopolis/model";

export type Edit = { name: string; gate: string; change: (t: BehaviorTrace) => boolean };

export const attempts: Edit[] = [
  ...["transfer", "task", "move"].map((kind): Edit => ({
    name: kind + " before reaching an indoor destination", gate: "body-consistency",
    change(t) {
      const x = t.state.find(s => s.kind === "spot" && !s.initial && s.travelSec && s.travelSec > 0 && s.seq !== undefined);
      if (!x || x.seq === undefined) return false;
      const point = { t: x.t, clock: x.clock, place: x.place, agent: x.agent, seq: x.seq + 1 };
      if (kind === "transfer") (t.transfers ??= []).push({ ...point, kind: "take", spot: x.spot, item: "keys", from: "", to: "", transferId: "early" });
      else if (kind === "task") (t.tasks ??= []).push({ ...point, kind: "start", room: x.room, taskId: "early", label: "use table", durationSec: 10 });
      else t.state.push({ ...point, kind: "spot", room: "outside", spot: "outside", activity: "", dwellSec: 0 });
      return true;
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
  { name: "claim a prompt was read from the inbox", gate: "text-receipt", change(t) {
    const m = t.textPresentations?.find(e => e.messageId && e.via === "prompt"
      && t.speech.some(s => s.kind === "phone" && s.messageId === e.messageId));
    if (!m) return false;
    m.via = "read";
    return true;
  } },
  { name: "count an empty lookup as information", gate: "complete-turn", change(t) {
    const r = t.action.find(a => a.verb === "read" && a.ok && a.read && /^Nothing (in [\s\S]+|new)\.$/u.test(a.result));
    if (!r?.read) return false;
    r.read.status = "content";
    return true;
  } },
  { name: "show a message during sleep", gate: "body-consistency", change(t) {
    const span = t.body?.spans.find(s => s.sleeping && s.end - s.begin > 2);
    const other = span && t.body?.spans.find(s => s.agent !== span.agent);
    if (!span || !other || t.startSec === undefined || !t.simSecondsPerTick) return false;
    const at = t.startSec + (span.begin + 1) * t.simSecondsPerTick;
    (t.textPresentations ??= []).push({ t: at, clock: formatClock(at), seq: Number.MAX_SAFE_INTEGER, via: "prompt",
      agent: span.agent, from: other.agent, messageId: "", text: "Here." });
    return true;
  } },
  { name: "unseen reader with no body", gate: "missing:actor coverage", change(t) {
    const from = t.body?.spans[0]?.agent;
    if (!from || t.startSec === undefined || t.body?.spans.some(s => s.agent === "extra-reader")) return false;
    (t.textPresentations ??= []).push({ t: t.startSec, agent: "extra-reader", from, messageId: "", seq: 1,
      via: "read", text: "Here.", clock: formatClock(t.startSec) });
    return true;
  } },
  { name: "put something down during two-handed work", gate: "task-boundaries", change(t) {
    const task = t.tasks?.find(e => e.kind === "start" && e.taskId && e.durationSec && requiresBothHands(e.prop ?? "", e.action ?? "")
      && !t.tasks?.some(q => q.taskId === e.taskId && q.kind !== "start" && q.t === e.t));
    if (!task) return false;
    const { agent, clock, t: at, place, room, seq } = task;
    (t.transfers ??= []).push({ agent, clock, t: at, place, seq: seq + 0.5, kind: "leave-item", spot: room,
      item: "cup", count: 1, transferId: "during-work", from: "", to: "" });
    t.transfers.sort((a, b) => a.t - b.t || a.seq - b.seq);
    return true;
  } },
  { name: "start typing during two-handed work", gate: "task-boundaries", change(t) {
    // Start and cancel in the very same tick. No duration padding or other missing event can explain the violation.
    const task = t.tasks?.find(e => e.kind === "start" && e.durationSec && requiresBothHands(e.prop ?? "", e.action ?? "")
      && !t.tasks?.some(q => q.taskId === e.taskId && q.kind !== "start" && q.t === e.t)
      && !t.drafts?.some(d => d.agent === e.agent && d.t <= e.t && e.t <= d.t + d.durationSec));
    const to = task && t.state.find(e => e.agent && e.agent !== task.agent)?.agent;
    if (!task || !to) return false;
    const { agent, clock, t: at, place, seq } = task;
    const draft = { agent, to, clock, t: at, place, characters: 6, durationSec: 2, typingWpm: 36, messageId: "test-while-working" };
    (t.drafts ??= []).push({ ...draft, seq: seq + 1, kind: "phone-draft" }, { ...draft, seq: seq + 2, kind: "phone-cancel" });
    t.drafts.sort((a, b) => a.t - b.t || a.seq - b.seq);
    return true;
  } },
];
