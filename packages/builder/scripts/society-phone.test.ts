import { expect, it, vi } from "vitest";
import { auditBehavior, buildBehaviorTrace, phoneRoom, renderScreenplay } from "@noopolis/model";
import { startSociety, WORLD_RECORD } from "./society-mind.ts";
import { mind, setup } from "./society-autonomy-fixture.ts";
import { receiveTexts, sendText, textComposer } from "./society-phone.ts";
import { decisionReceipt, logWake, outcomeOf } from "./society-turn-evidence.ts";
import { verbTools } from "./society-verbs.ts";
import { inFlight, unreadNews } from "./society-talk-bridge.ts";
import type { MoltnetMessage } from "./society-payload.ts";

const words = "I’ll be there at noon 🕛";
function messaging(step = 1) {
  const { world, view, where, autonomy } = setup();
  const advance = (tick: number) => {
    view.tick = tick;
    view.simTimeSec = tick * step;
    view.simSecondsPerTick = step;
    world.clock(tick);
  };
  for (const who of ["lucia", "diego"]) world.addItem(who, { id: who + "-phone", label: "phone", kind: "tool", count: 1 });
  advance(0);
  const messages: MoltnetMessage[] = [], notices: string[] = [], errors: unknown[] = [];
  const transport = {
    roomMessages: async (id: string) => ({ messages: id === phoneRoom("lucia", "diego") ? messages : [] }),
    send: async () => { messages.push({ from: { id: "lucia" }, parts: [{ text: words }] }); },
  };
  const flight = inFlight();
  const poses: unknown[] = [];
  const composer = textComposer(world, "test", flight.track, e => errors.push(e), autonomy.tasks, event => poses.push(event));
  const tick = (n: number) => { advance(n); composer.advance(); };
  const toolsFor = (id: string) => verbTools({
    mind, world, transport, networks: [], phoneRoom, compose: composer.start,
    goPlace() {}, board() {}, leave() {}, acted: (_, action) => notices.push(action), said() {},
    wake: (who, why) => notices.push(who + " " + why), phoned: (_, to) => notices.push(to + " sent"),
    onPhoneArouse: (_, to) => notices.push(to + " buzz"),
  }, id);
  const tools = toolsFor("lucia");
  const text = async () => {
    const tool = tools.find(t => t.name === "say");
    if (!tool) throw Error("Missing text tool");
    return (await tool.execute("call", { on: "phone", to: "@diego", text: words })).content.map(p => p.text).join("");
  };
  const read = () => receiveTexts(world, transport, "diego", { via: "read" });
  const trace = () => buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: step, durationSec: world.seconds() + step });
  const draft = () => world.record.find(e => e.kind === "phone-draft");
  return { poses, advance, tick, text, world, toolsFor, where, notices, trace, read, errors, messages, composer, flight, draft, transport };
}

it.each([1, 5, 60])("sends after the last keystroke at %is steps, without leaking draft content or delaying other work", async step => {
  const m = messaging(step);
  expect(await m.text()).toMatch(/start typing.*has not been sent yet/);
  expect(m.world.record.at(-1)).toMatchObject({ verb: "say", ok: true });
  expect(m.draft()).toMatchObject({ agent: "lucia", to: "diego", characters: [...words].length });
  const due = Math.ceil([...words].length * 12 / Number(m.draft()?.typingWpm));
  expect(m.draft()?.durationSec).toBe(due);
  expect(m.composer.status("lucia")).toMatch(/Diego.*has not been sent yet/);
  expect(m.composer.status("lucia")).not.toContain(words);
  expect(m.composer.status("diego")).toBe("");
  expect(decisionReceipt(m.world.record, "Done.")).toEqual({ choice: undefined, text: "starts typing", outcome: "acted" });
  expect(await m.text()).toContain("Finish that one first");
  expect(m.world.record.at(-1)).toMatchObject({ verb: "say", ok: false });
  const last = Math.ceil(due / step);
  m.tick(last - 1);
  await m.flight.idle();
  expect(await m.read()).toEqual([]);
  expect(m.messages).toEqual([]);
  expect(m.notices).toEqual([]);
  expect(m.poses).toEqual([{ kind: "typing", agent: "lucia", active: true }]);
  expect(decisionReceipt(m.world.record, "Done.")).toEqual({ choice: undefined, text: "starts typing / action refused", outcome: "acted" });
  expect(renderScreenplay(m.trace(), { observableOnly: true })).not.toContain(words);
  expect(auditBehavior(m.trace()).texts.timing.drafts).toMatchObject([{ status: "cutoff" }]);
  m.tick(last);
  m.tick(last);
  await m.flight.idle();
  expect(m.errors).toEqual([]);
  expect(m.poses).toEqual([expect.objectContaining({ active: true }), { kind: "typing", agent: "lucia", active: false }]);
  expect(m.notices.filter(r => /diego (buzz|sent|a message)/.test(r))).toHaveLength(3);
  expect(m.composer.status("lucia")).toBe("");
  expect(m.messages).toHaveLength(1);
  expect(outcomeOf("say", m.world.record.filter(e => e.kind === "phone-draft"))).toBe(true);
  expect(outcomeOf("say", m.world.record.filter(e => e.kind === "phone"))).toBe(false);
  expect(await m.read()).toEqual([]);
  m.tick(last + 1);
  expect((await m.read()).join(" ")).toContain(words);
  expect(await m.read()).toEqual([]);
  expect(auditBehavior(m.trace()).texts).toMatchObject({ checked: 0, errors: [], records: [{ status: "unverified-read" }],
    timing: { drafts: [{ status: "sent", afterSec: last * step }] } });
});

it.each(["sleep", "lost phone", "rewind"])("does not send a draft interrupted by %s", async why => {
  const m = messaging();
  m.tick(10);
  await m.text();
  if (why === "sleep") m.where["lucia"] = { place: "flat", moving: false, sleeping: true };
  if (why === "lost phone") m.world.of("lucia").items = [];
  m.tick(why === "rewind" ? 5 : 11);
  expect(m.poses).toEqual([expect.objectContaining({ active: true }), { kind: "typing", agent: "lucia", active: false }]);
  m.tick(100);
  await m.flight.idle();
  expect(m.messages).toHaveLength(0);
  expect(m.notices).toEqual([]);
  expect(m.composer.status("lucia")).toBe("");
  expect(m.world.record.filter(e => e.kind === "phone-cancel")).toHaveLength(1);
  if (why !== "rewind") expect(auditBehavior(m.trace()).texts.timing.drafts).toMatchObject([{ status: "cancelled" }]);
});

it("handles failed delivery once without a ghost receipt and frees the sender to try again", async () => {
  const m = messaging();
  m.transport.send = async () => { throw Error("unavailable"); };
  await m.text();
  m.tick(60);
  await m.flight.idle();
  expect(m.errors).toHaveLength(1);
  expect(m.world.record.filter(e => e.kind === "phone")).toEqual([]);
  expect(m.world.record.filter(e => e.kind === "phone-cancel")).toHaveLength(1);
  expect(m.notices).toEqual([]);
  expect(await m.text()).toContain("start typing");
});

it("opposite concurrent sends in a shared mailbox must both settle before reads", async () => {
  let finish: (() => void) | undefined;
  const m = messaging(), gate = new Promise<void>(resolve => { finish = resolve; });
  const pending = sendText(m.world, "lucia", "diego", words, async () => { await m.transport.send(); await gate; });
  await sendText(m.world, "diego", "lucia", "Hi.", async () => {});
  expect(await m.read()).toEqual([]);
  finish?.();
  await pending;
  m.tick(1);
  expect((await m.read()).join(" ")).toContain(words);
});

it("rechecks the send tick when a mailbox request resolves after the last keystroke", async () => {
  const m = messaging();
  await m.text();
  const due = Number(m.draft()?.durationSec);
  m.tick(due - 1);
  const request = m.transport.roomMessages;
  let release: (() => void) | undefined;
  const gate = new Promise<void>(resolve => { release = resolve; });
  m.transport.roomMessages = async id => { await gate; return request(id); };
  const waiting = m.read();
  m.tick(due);
  await m.flight.idle();
  release?.();
  expect(await waiting).toEqual([]);
  m.tick(due + 1);
  expect((await m.read()).join(" ")).toContain(words);
  expect(await m.read()).toEqual([]);
  expect(auditBehavior(m.trace()).texts).toMatchObject({ checked: 0, errors: [], unlinked: 0, records: [{ status: "unverified-read" }] });
});

it("issues the receipt with the prompt even if preparation crosses ticks and an earlier prompt was abandoned", async () => {
  const m = messaging(), seen = vi.fn();
  await sendText(m.world, "lucia", "diego", words, m.transport.send);
  m.tick(1);
  const draft = () => unreadNews(m.transport, m.world, "diego", [], seen);
  expect((await draft()).phoneLines.join(" ")).toContain(words);
  m.tick(2);
  expect(m.trace().textPresentations).toEqual([]);
  expect(seen).not.toHaveBeenCalled();
  const news = await draft();
  expect(news.phoneLines.join(" ")).toContain(words);
  m.tick(4);
  news.present();
  logWake(m.world, "diego", 2, news.phoneLines.join(" "), []);
  news.present();
  expect(seen).toHaveBeenCalledTimes(1);
  expect((await draft()).phoneLines).toEqual([]);
  expect(auditBehavior(m.trace()).texts).toMatchObject({ checked: 1, errors: [], unlinked: 0,
    records: [{ status: "presented", afterSec: 4 }] });
});

it("links a second sender whose message arrived during another mailbox lookup", async () => {
  const m = messaging();
  await sendText(m.world, "lucia", "diego", words, m.transport.send);
  m.tick(1);
  const request = m.transport.roomMessages;
  m.transport.roomMessages = async id => {
    if (id !== phoneRoom("alma", "diego")) return request(id);
    await sendText(m.world, "alma", "diego", words, async () => {});
    m.tick(2);
    return { messages: [{ from: { id: "alma" }, parts: [{ text: words }] }] };
  };
  const inbox = m.toolsFor("diego").find(t => t.name === "read");
  if (!inbox) throw Error("Missing read tool");
  const output = (await inbox.execute("call", { from: "phone" })).content.map(c => c.text).join("");
  expect(output).toContain("Alma Ruiz: “" + words + "”");
  expect(output).toContain("Lucía Vega: “" + words + "”");
  expect(auditBehavior(m.trace()).texts).toMatchObject({ checked: 2, errors: [], unlinked: 0 });
});

it.each([false, true])("delivers both texts in the live driver and allows a turn while typing (structured %s)", async structured => {
  const requests: { model: string; body: string; tick: number }[] = [];
  const reply = "See you then.", typed = new Set<string>();
  const typing: { tick: number; agent: string; active: boolean }[] = [];
  let tick = 0;
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const body = String(init.body), { model } = JSON.parse(body) as { model: string };
    requests.push({ body, model, tick });
    const send = !typed.has(model) && (model === "lucia" || body.includes(words));
    if (send) typed.add(model);
    const args = !send ? {} : model === "lucia" ? { to: "@diego", on: "phone", text: words }
      : { to: "@lucia", on: "phone", text: reply };
    if (structured) {
      const content = JSON.stringify({ name: send ? "say" : "wait", arguments: args });
      return Response.json({ choices: [{ message: { role: "assistant", content } }] });
    }
    return Response.json({ choices: [{ message: { role: "assistant", content: "", tool_calls: [
      { type: "function", id: "call" + requests.length, function: { name: send ? "say" : "wait", arguments: JSON.stringify(args) } },
    ] } }] });
  });
  const module = { ...mind, openBrowserMemory: (opts: Parameters<typeof mind.openBrowserMemory>[0]) =>
    mind.openBrowserMemory({ ...opts, ledger: "memory" }) };
  const model = (id: string) => ({ source: "endpoint" as const, ref: id, provider: "local", model: id, baseUrl: "https://example.invalid", key: "",
    ...(structured && { structuredActions: { seed: "messages" } }) });
  const ids = ["lucia", "diego"];
  try {
    const run = await startSociety(module, {
      agents: ids.map(id => ({ id, name: id, body: "llm", rules: "deterministic", voice: false,
        items: [{ id: id + "-phone", kind: "tool", label: "phone", count: 1 }], home: "flat", day: [{ at: 540, to: "shop" }] })),
      places: [{ id: "flat", name: "Home", kind: "home" }, { id: "shop", name: "Market", kind: "shop" }],
      models: { lucia: model("lucia"), diego: model("diego") }, beatMs: 0, local: null, narrator: null, seed: "phone",
      post(event) { if (event.kind === "typing") typing.push({ ...event, tick }); },
    });
    try {
      for (; tick < 125; tick++) {
        const minute = 540 + Math.floor(tick / 60);
        run.observe({ tick, day: 0, time: "09:0" + (minute - 540), minute, simTimeSec: 32400 + tick, simSecondsPerTick: 1,
          agents: ids.map(id => ({ id, place: "flat", moving: false })) });
        if (tick) run.step();
        await run.idle();
      }
      const worldEvents = (await run.files()).find(f => f.path === WORLD_RECORD)?.text ?? "";
      const trace = buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: tick });
      const a = auditBehavior(trace);
      if (structured) {
        expect(requests.some(r => r.body.includes('"required":["on","to","text"]'))).toBe(true);
        expect(trace.speech.some(s => s.kind !== "phone")).toBe(false);
      }
      expect(a.texts.errors).toEqual([]);
      expect(a.texts.timing.drafts.map(r => r.status)).toEqual(["sent", "sent"]);
      expect(a.texts.records.map(r => r.status)).toEqual(["presented", "presented"]);
      expect(a.texts.timing.returns).toMatchObject([{ agent: "diego", startsAfterSec: 0, inSameTick: false }]);
      const sent = trace.speech.find(s => s.kind === "phone" && s.agent === "lucia");
      if (!sent) throw Error("No text in world record");
      const at = sent.t - 32400;
      const start = (a.texts.timing.drafts[0]?.t ?? 32400) - 32400;
      expect(typing.filter(e => e.agent === "lucia")).toEqual([
        { kind: "typing", agent: "lucia", active: true, tick: start },
        { kind: "typing", agent: "lucia", active: false, tick: at },
      ]);
      expect(requests.some(r => r.model === "diego" && r.tick >= start && r.tick < at)).toBe(true);
      expect(requests.some(r => r.model === "diego" && r.body.includes(words))).toBe(true);
      expect(requests.filter(r => r.model === "diego" && r.body.includes(words)).every(r => r.tick > at)).toBe(true);
    } finally { run.stop(); }
  } finally { vi.unstubAllGlobals(); }
}, 30000);

it.each(["phone", ""])("commits an explicit %s read only with the successful result, even across ticks", async from => {
  const m = messaging();
  await sendText(m.world, "lucia", "diego", words, m.transport.send);
  m.tick(1);
  const tool = m.toolsFor("diego").find(t => t.name === "read");
  if (!tool) throw Error("Missing read tool");
  const read = () => tool.execute("look", from ? { from } : {});
  const request = m.transport.roomMessages;
  let fail = true;
  m.transport.roomMessages = async id => {
    if (id === phoneRoom("diego", "nico")) {
      expect(m.trace().textPresentations).toHaveLength(0);
      if (fail) throw Error("Offline");
      m.tick(4);
    }
    return request(id);
  };
  await expect(read()).rejects.toThrow("Offline");
  expect(m.trace().textPresentations).toHaveLength(0);
  expect(m.world.cursor("diego", phoneRoom("diego", "lucia"))).toBe(0);
  fail = false;
  const content = await read();
  expect(content.content.map(p => p.text).join("")).toContain("Lucía Vega: “" + words + "”");
  const trace = m.trace(), readId = trace.action.at(-1)?.read?.id;
  expect(readId).toBeTruthy();
  expect(trace.textPresentations).toMatchObject([{ clock: "08:00:04", via: "read", sender: "Lucía Vega", readId }]);
  expect(auditBehavior(trace).texts).toMatchObject({ checked: 1, errors: [], records: [{ status: "presented", afterSec: 4 }] });
  m.transport.roomMessages = request;
  await read();
  expect(m.trace().textPresentations).toHaveLength(1);
});

it("distinguishes composing, transport and confirmed send without exposing the unsent body", async () => {
  const m = messaging();
  let release: (() => void) | undefined;
  const gate = new Promise<void>(resolve => { release = resolve; });
  m.composer.start("lucia", "diego", words, id => sendText(m.world, "lucia", "diego", words, async () => {
    await gate;
    await m.transport.send();
  }, id));
  const due = Number(m.draft()?.durationSec);
  expect(due).toBeGreaterThan(1);
  m.tick(due - 1);
  expect(m.composer.status("lucia")).toContain("1s left). This text has not been sent yet.");
  m.tick(due);
  expect(m.composer.status("lucia")).toContain("Delivery is unconfirmed");
  expect(m.composer.status("diego")).toBe("");
  expect(m.world.record.some(e => e.kind === "phone")).toBe(false);
  release?.();
  await m.flight.idle();
  expect(m.composer.status("lucia")).toBe("");
  expect(m.world.record.filter(e => e.kind === "phone")).toHaveLength(1);
});
