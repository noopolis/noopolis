import { test, expect } from "vitest";
import { buildBehaviorTrace, observerTimeline } from "@noopolis/model";
import { driver, launch } from "../e2e/browser.ts";
import { timelineHtml, type TimelineRun } from "./timeline-page.ts";

test("reads a local timeline by keyboard or cell without treating a name in a quote as a participant", { skip: !driver }, async t => {
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 840 } });
  const errors: string[] = [];
  page.on("pageerror", err => errors.push(err.message));
  const report = (name: string): TimelineRun => ({
    name, passed: true, packId: "check", coverage: { noEvidence: [], checkedRules: 1, totalRules: 1, ratio: 1 },
    failedGates: [], missingEvidence: [],
    ...observerTimeline(buildBehaviorTrace({ durationSec: 125, simSecondsPerTick: 1, worldEvents: [
      { tick: 0, minute: 439, kind: "arrive", place: "home", agent: "p" },
      { tick: 8, kind: "say", agent: "p", text: "Where is q today?" },
      { tick: 15, kind: "task_end", taskId: "a", agent: "p", action: "make coffee", status: "completed" },
      { tick: 62, kind: "say", agent: "q", place: "Shop <i>here</i>", text: name + " <i>Hi</i>" },
      { tick: 115, kind: "task_end", taskId: "b", agent: "p", action: "make coffee", status: "completed" },
      { tick: 121, kind: "verb", agent: "p", verb: "take", ok: false, result: "Nothing here." },
    ] })),
  });
  await page.setContent(timelineHtml([report("A"), report("B")]));
  expect(errors).toEqual([]);
  // Long reference counts and short run counts still need a common visual scale.
  for (const width of [390, 728]) {
    await page.setViewportSize({ width, height: 840 });
    const tracks = await page.locator("#compare .track").evaluateAll(nodes => nodes.map(node => {
      const rect = node.getBoundingClientRect();
      return [rect.left, rect.width];
    }));
    expect(tracks.length).toBe(3);
    expect(tracks.every(row => row[0] === tracks[0]?.[0] && row[1] === tracks[0]?.[1])).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 840 });
  const minute = page.locator("#map button");
  const places = page.locator("#spoken-places");
  expect(await minute.count()).toBe(3);
  expect(await places.isVisible()).toBe(false);
  expect(await page.locator("#clock").textContent()).toContain("07:21");
  await minute.nth(2).press("ArrowLeft");
  expect(await places.textContent()).toBe("Shop <i>here</i> · 1 spoken line · 1 speaker");
  expect(await places.locator("i").count()).toBe(0);
  const events = page.locator("#events");
  expect(await events.textContent()).toContain("B <i>Hi</i>");
  expect(await events.locator("i").count()).toBe(0);
  await page.locator("#compare button").first().click();
  expect(await events.textContent()).toContain("A <i>Hi</i>");
  await minute.first().locator("i").nth(1).click();
  expect(await page.locator("#actor").inputValue()).toBe("q");
  expect(await places.isVisible()).toBe(false);
  expect(await events.textContent()).toContain("No matching");
  await page.locator("#jump").click();
  expect(await events.textContent()).toContain("Nothing here");
  expect(await page.locator("#lead").textContent()).toContain("completed make coffee twice");
  await page.locator("#first").click();
  expect(await events.locator(".marked time").first().textContent()).toBe("07:19:15");
  await page.locator("#last").click();
  expect(await events.locator(".marked time").first().textContent()).toBe("07:20:55");
  await page.locator("#metric").selectOption({ label: "Refused attempts" });
  expect(await page.locator("#compare .value").first().textContent()).toBe("1/1 · 100.0%");
  for (const label of ["Retries of an open offer", "Repeated balance checks", "Same display in consecutive responses"]) {
    await page.locator("#metric").selectOption({ label });
    expect(await page.locator("#compare .value").first().textContent()).toBe("n/a");
  }
  await page.locator("#metric").selectOption({ label: "Repeated wording" });
  expect(await page.locator("#compare .value").first().textContent()).toBe("n/a");
  await page.locator("#metric").selectOption({ label: "No words got through" });
  expect(await page.locator("#compare .value").first().textContent()).toBe("n/a");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("scrubs a long recording, preserves a matching time and searches by participant or the later clock", { skip: !driver }, async t => {
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 365, height: 830 } });
  const errors: string[] = [];
  page.on("pageerror", err => errors.push(err.message));
  const sample = (minute: number): TimelineRun => ({
    name: String(minute), passed: false, packId: "check", coverage: { noEvidence: [], checkedRules: 1, totalRules: 1, ratio: 1 },
    failedGates: ["complete-turn"], missingEvidence: [],
    ...observerTimeline(buildBehaviorTrace({ durationSec: 6300, simSecondsPerTick: 1, worldEvents: [
      { tick: 0, minute, kind: "arrive", agent: "lucía", place: "flat" },
      { tick: 10, kind: "wake", agent: "lucía", place: "flat", text: "private marker" },
      { tick: 180, kind: "say", agent: "lucía", place: "flat", text: "Morning." },
    ] })),
  });
  await page.setContent(timelineHtml([sample(600), sample(561), sample(560)]));
  const scrub = page.locator("#scrub"), query = page.locator("#query");
  expect(await scrub.isVisible()).toBe(true);
  await scrub.press("End");
  expect(await page.locator("#clock").textContent()).toContain("11:04");
  await page.locator("#run").selectOption("561");
  expect(await page.locator("#clock").textContent()).toContain("11:04");
  expect(await scrub.inputValue()).toBe("104");
  await query.fill("LUCIA missing");
  expect(await page.locator("#lead").textContent()).toContain("decision missing");
  await page.locator("#first").click();
  expect(await page.locator("#clock").textContent()).toContain("09:21");
  expect(await page.locator("#align").textContent()).toBe("");
  await query.fill("10:00:00");
  expect(await page.locator("#pair").isDisabled()).toBe(true);
  expect(await page.locator("#first").isVisible()).toBe(false);
  await query.fill("gap 11:05:59");
  expect(await page.locator("#lead").textContent()).toContain("cut off");
  await page.locator("#last").click();
  expect(await page.locator("#clock").textContent()).toContain("11:05");
  await page.locator("#map button").last().press("Home");
  await page.locator("#run").selectOption("600");
  expect(await page.locator("#clock").textContent()).toContain("10:00");
  expect(await page.locator("#align").textContent()).toContain("No unique match");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("showing speech receipts keeps masked words, private prompts and unverified speech separate", { skip: !driver }, async t => {
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 365, height: 800 } });
  const trace = buildBehaviorTrace({ durationSec: 60, simSecondsPerTick: 1, worldEvents: [
    { tick: 0, kind: "say", line: "1", place: "flat", room: "desk", agent: "a", text: "Only <em>coffee</em> please" },
    { tick: 1, kind: "heard", line: "1", agent: "b", band: "partial", text: "... <em>coffee</em> ..." },
    { tick: 3, kind: "wake", agent: "b", place: "flat", room: "desk", text: "private marker. (partly heard) said: “... <em>coffee</em> ...”", heardLines: ["1"] },
    { tick: 3, kind: "say", line: "2", agent: "b", place: "flat", room: "desk", text: "Sure." },
  ] });
  const report = { ...observerTimeline(trace), name: "example", passed: true, packId: "test",
    coverage: { noEvidence: [], checkedRules: 1, totalRules: 1, ratio: 1 }, failedGates: [], missingEvidence: [] };
  const html = timelineHtml([report]);
  expect(html).not.toContain("private marker");
  await page.setContent(html);
  const input = page.locator("#inputs"), detail = page.locator("#events .heard");
  expect(await detail.count()).toBe(0);
  await input.check();
  expect(await detail.textContent()).toContain("a (partial) “... <em>coffee</em> ...”");
  expect(await detail.locator("em").count()).toBe(0);
  expect(await detail.textContent()).not.toContain("please");
  await input.uncheck();
  expect(await detail.count()).toBe(0);
});

test("steps through conflicting minutes and highlights the selected event", { skip: !driver }, async t => {
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 370, height: 780 } });
  const row = { agent: "p", place: "flat", kind: "leave-item", item: "coffee", spot: "doorway" };
  const trace = buildBehaviorTrace({ durationSec: 125, simSecondsPerTick: 1, worldEvents: [
    { ...row, kind: "arrive", minute: 600, tick: 0 }, { ...row, tick: 61 }, { ...row, tick: 64 }, { ...row, tick: 122 },
  ] });
  trace.body = { frames: 125, spans: [{ agent: "p", place: "flat", room: "kitchen", begin: 0, end: 125, activity: "", taskId: "", sleeping: false }] };
  const report: TimelineRun = { name: "door", passed: false, packId: "check", ...observerTimeline(trace),
    missingEvidence: [], coverage: { checkedRules: 1, totalRules: 1, ratio: 1, noEvidence: [] }, failedGates: ["body-consistency"] };
  await page.setContent(timelineHtml([report]));
  expect(await page.locator("#compare .value").first().textContent()).toContain("2/3");
  await page.locator("#issue").click();
  expect(await page.locator("#conflicts button").count()).toBe(2);
  await page.locator("#conflicts button").last().click();
  expect(await page.locator(".marked time").first().textContent({ timeout: 2500 })).toBe("10:01:04");
  await page.locator("#issue").click();
  expect(await page.locator("#conflicts").textContent()).toContain("10:02:02");
  await page.locator("#issue").click();
  expect(await page.locator("#conflicts").textContent()).toContain("10:01:01");
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
});

test("compares the same two people across recordings while preserving unknowns and sleep", { skip: !driver }, async t => {
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 365, height: 740 } });
  const report = (name: string, members: string[], asleep: boolean): TimelineRun => {
    const trace = buildBehaviorTrace({ durationSec: 120, simSecondsPerTick: 1, worldEvents: [
      { tick: 0, kind: "arrive", agent: "p", place: "home" },
    ], body: { frames: 120, spans: members.map(agent => ({ agent, place: "home", room: "office", activity: "",
      sleeping: asleep && agent === "q", taskId: "", begin: 0, end: agent === "p" ? 100 : 120 })) } });
    return { name, passed: true, packId: "check", coverage: { noEvidence: [], checkedRules: 1, totalRules: 1, ratio: 1 },
      failedGates: [], missingEvidence: [], ...observerTimeline({ ...trace, households: [{ home: "home", members, children: [] }] }) };
  };
  await page.setContent(timelineHtml([report("A", ["p", "q", "r"], true), report("B", ["r", "q", "p"], false)]));
  await page.locator("#metric").selectOption({ label: "Awake in the same room" });
  const select = page.locator("#household");
  expect(await select.locator("option").count()).toBe(3);
  const values = page.locator("#compare .value");
  expect(await values.allTextContents()).toEqual(["0/100 · 0.0%", "100/100 · 100.0%"]);
  await page.locator("#compare button").first().click();
  expect(await page.locator("#guide").textContent()).toContain("100s at least one asleep");
  expect(await page.locator("#guide").textContent()).toContain("20s unknown");
  await select.selectOption({ index: 1 });
  expect(await values.allTextContents()).toEqual(["100/100 · 100.0%", "100/100 · 100.0%"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator("#metric").selectOption({ index: 0 });
  expect(await select.isVisible()).toBe(false);
});

test("finds a pantry mismatch even when all recorded body positions agree", { skip: !driver }, async t => {
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 365, height: 740 } });
  const item = { agent: "a", place: "flat", room: "kitchen", taskId: "u" };
  const work = { ...item, action: "unpack groceries", prop: "table", durationSec: 2 };
  const label = "half-dozen eggs";
  const trace = buildBehaviorTrace({ durationSec: 90, simSecondsPerTick: 1, worldEvents: [
    { ...item, tick: 0, kind: "arrive" }, { ...work, tick: 61, kind: "used" },
    { ...work, tick: 63, kind: "task_end", status: "completed", expectsUnpack: true },
    { ...item, tick: 63, kind: "pantry", action: "pantry-restocked", homeId: "flat", sourceLabel: label, item: "eggs", added: 1 },
    { ...item, tick: 63, kind: "unpacked", tracksStock: true, goods: [{ label, count: 1 }] },
  ] });
  const report: TimelineRun = { name: "pantry", passed: false, packId: "check", ...observerTimeline(trace),
    missingEvidence: [], coverage: { checkedRules: 1, totalRules: 1, ratio: 1, noEvidence: [] }, failedGates: ["task-boundaries"] };
  await page.setContent(timelineHtml([report]));
  await page.getByRole("button", { name: "Next pantry conflict" }).click({ timeout: 2000 });
  expect(await page.locator("#conflicts").textContent()).toContain("expected 6 pantry units, credited 1");
  expect(await page.locator(".marked time").first().textContent({ timeout: 2500 })).toBe("00:01:03");
  await page.locator("#query").fill("eggs");
  expect(await page.locator("#lead").textContent()).toContain("half-dozen eggs 1/6");
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
});

test("finds a word outside detected pairs, separates initial tools and steps through same-second hits", { skip: !driver }, async t => {
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 720 } });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const report = (list: boolean): TimelineRun => {
    const opening = { tick: 0, kind: "portable-stock", items: [
      { id: "box", item: "Álex's <i>cardboard</i> box", place: "flat", spot: "table" },
    ] };
    const trace = buildBehaviorTrace({ durationSec: 121, simSecondsPerTick: 1, worldEvents: [
      { tick: 0, kind: "arrive", agent: "a", place: "flat", room: "kitchen" }, ...(list ? [opening] : []),
      { tick: 6, agent: "a", kind: "say", place: "flat", room: "kitchen", text: "Álex, where is your box?" },
      { tick: 6, agent: "b", kind: "say", place: "flat", room: "kitchen", text: "Which box?" },
      { tick: 70, agent: "b", kind: "wake", text: "Private words not for search." },
      { tick: 76, agent: "b", kind: "say", place: "flat", room: "kitchen", text: "The box is on the table." },
    ] });
    trace.households = [{ home: "flat", members: ["a", "b"], children: [] }];
    return { name: list ? "With stock" : "Legacy", passed: true, packId: "check",
      coverage: { noEvidence: [], checkedRules: 1, totalRules: 1, ratio: 1 }, failedGates: [], missingEvidence: [], ...observerTimeline(trace) };
  };
  await page.setContent(timelineHtml([report(false), report(true)]));
  await page.locator("#searchbox summary").click();
  const query = page.locator("#events-query"), mark = page.locator("#events .marked");
  await query.fill("ALEX box");
  expect(await page.locator("#hits").textContent()).toContain("1 event");
  expect(await page.locator("#at-start").textContent()).toContain("flat · table");
  expect(await page.locator("#at-start i").count()).toBe(0);
  await query.fill("BOX");
  expect(await page.locator("#hits").textContent()).toBe("3 events in 2 minutes");
  await query.press("Enter");
  expect(await mark.textContent()).toContain("where is your box");
  await query.press("Enter");
  expect(await mark.textContent()).toContain("Which box?");
  await page.locator("#hit-next").click();
  expect(await mark.textContent()).toContain("on the table");
  await query.press("Shift+Enter");
  expect(await mark.textContent()).toContain("Which box?");
  await page.locator("#run").selectOption({ index: 0 });
  expect(await page.locator("#at-start").textContent()).toContain("unavailable");
  await page.locator("#hit-back").click();
  expect(await mark.textContent()).toContain("on the table");
  await query.fill("private words");
  expect(await page.locator("#hit-next").isDisabled()).toBe(true);
  expect(await mark.count()).toBe(0);
  await page.locator("#metric").selectOption({ label: "Room checks for home speech" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("a spoken claim can be compared with observed locations even when filtering by the speaker", { skip: !driver }, async t => {
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 340, height: 620 } });
  const trace = buildBehaviorTrace({ durationSec: 60, simSecondsPerTick: 1, worldEvents: [
    { tick: 0, kind: "say", place: "shop", room: "desk", agent: "a", text: "Morning." },
    { tick: 4, kind: "say", place: "shop", room: "desk", agent: "a", text: "B is here. <i>Right?</i>" },
  ] });
  const span = { begin: 0, end: 60, agent: "a", place: "shop", room: "desk", sleeping: false, taskId: "", activity: "" };
  trace.body = { frames: 60, spans: [span, { ...span, agent: "b", begin: 4, place: "flat", room: "study <em>home</em>" }] };
  const r = { name: "Claims", ...observerTimeline(trace), passed: false, packId: "check",
    coverage: { noEvidence: [], checkedRules: 0, totalRules: 1, ratio: 0 }, failedGates: [], missingEvidence: [] };
  await page.setContent(timelineHtml([r]));
  await page.locator("#actor").selectOption({ index: 1 });
  const list = page.locator("#events .locate"), panel = page.getByRole("dialog");
  await list.first().click();
  expect(await panel.locator("#prior").textContent()).toBe("Before start");
  await panel.getByRole("button", { name: "Close" }).click();
  await list.last().focus();
  await page.keyboard.press("Enter");
  expect(await panel.locator("#event-text").textContent()).toContain("B is here. <i>Right?</i>");
  expect(await panel.locator("#prior").textContent()).toBe("Prior · 00:00:03");
  expect(await panel.locator("#same").textContent()).toBe("Tick · 00:00:04");
  expect(await panel.locator("tbody tr").last().locator("th,td").allTextContents()).toEqual(["b", "No frame", "flat / study <em>home</em>"]);
  expect(await panel.locator("em,i").count()).toBe(0);
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  expect(await panel.count()).toBe(0);
  expect(await list.last().evaluate(el => el === document.activeElement)).toBe(true);
  await page.locator("#actor").selectOption({ index: 2 });
  expect(await list.count()).toBe(1);
  const own = await page.locator("#events").textContent();
  expect(own).toContain("b seen, no activity shown");
  expect(own).not.toContain("B is here.");
});

test("compares two spoken lines and picks the exact utterance even at a simultaneous start", { skip: !driver }, async t => {
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 335, height: 700 } });
  const say = (tick: number, agent: string, line: string, text: string) => ({ tick, agent, line, kind: "say", place: "home", text });
  const words = "I can bring the blue tea cups";
  const report: TimelineRun = { ...observerTimeline(buildBehaviorTrace({ durationSec: 90, simSecondsPerTick: 1, worldEvents: [
    say(1, "q", "t1", "What about water?"), say(1, "p", "s1", words + ", if we find them."),
    say(6, "p", "s3", "I’ll check on the kettle."), say(48, "p", "s4", "I will check that kettle later."),
    { ...say(52, "p", "s5", "I’ll fetch the newspaper."), room: "den" },
    { ...say(60, "q", "t3", "I will fetch a newspaper too."), room: "den" },
    say(65, "q", "t2", "Okay."), say(65, "p", "s2", "Found them! " + words + " <b>now</b>."),
  ] })), name: "day", passed: true, packId: "check", failedGates: [], missingEvidence: [],
    coverage: { noEvidence: [], checkedRules: 1, totalRules: 1, ratio: 1 } };
  await page.setContent(timelineHtml([report]));
  const query = page.locator("#query"), wording = page.locator("#wording");
  await query.fill("blue found");
  expect(await wording.locator("mark").allTextContents()).toEqual([words, words]);
  expect(await wording.textContent()).toContain(" <b>now</b>.");
  expect(await wording.locator("b").count()).toBe(0);
  expect(await wording.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.locator("#first").click();
  expect(await page.locator("#events .marked").allTextContents()).toEqual([expect.stringContaining("if we find")]);
  await page.locator("#last").click();
  expect(await page.locator("#events .marked").allTextContents()).toEqual([expect.stringContaining("Found them!")]);
  await query.fill("future kettle");
  expect(await wording.locator("mark").allTextContents()).toEqual(["I’ll check on the kettle", "I will check that kettle"]);
  await page.locator("#last").click();
  expect(await page.locator("#events .marked").allTextContents()).toEqual([expect.stringContaining("kettle later")]);
  await query.fill("two personal offers");
  expect(await wording.locator("mark").allTextContents()).toEqual(["I’ll fetch the newspaper", "I will fetch a newspaper"]);
  await page.locator("#first").click();
  expect(await page.locator("#events .marked").allTextContents()).toEqual([expect.stringContaining("fetch the newspaper")]);
  await page.locator("#last").click();
  expect(await page.locator("#events .marked").allTextContents()).toEqual([expect.stringContaining("newspaper too")]);
  await query.fill("nothing here");
  expect(await wording.isVisible()).toBe(false);
  expect(await wording.textContent()).toBe("");
});

test("locates a two-person greeting with no explicit recipient and excludes an uncertain position", { skip: !driver }, async t => {
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
  const trace = buildBehaviorTrace({ durationSec: 60, simSecondsPerTick: 1, worldEvents: [
    { tick: 10, kind: "say", line: "A", agent: "cashier", place: "shop", text: "Good morning, Alex and Zoe!" },
    { tick: 14, kind: "say", line: "B", agent: "cashier", place: "shop", text: "Hello, Kai!" },
  ] });
  const span = { begin: 0, end: 60, activity: "", sleeping: false, taskId: "", place: "shop", room: "door" };
  trace.body = { frames: 60, spans: [
    { ...span, agent: "cashier" }, { ...span, agent: "alex", place: "flat" },
    { ...span, agent: "zoe" }, { ...span, agent: "kai", end: 15 },
  ] };
  const report: TimelineRun = { name: "counter", passed: true, packId: "check", ...observerTimeline(trace),
    missingEvidence: [], coverage: { checkedRules: 1, totalRules: 1, ratio: 1, noEvidence: [] }, failedGates: [] };
  await page.setContent(timelineHtml([report]));
  await page.locator("#metric").selectOption({ label: "Spoken name at another place" }, { timeout: 2500 });
  expect(await page.locator("#compare .value").textContent()).toContain("1/2");
  await page.locator("#query").fill("named alex");
  expect(await page.locator("#lead").textContent()).toContain("different place");
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
});

test("finds repeated checks within one decision even after the clock advances", { skip: !driver }, async t => {
  const browser = await launch();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 810 } });
  const props = { agent: "clara", thing: "phone" };
  const trace = buildBehaviorTrace({ durationSec: 60, simSecondsPerTick: 1, worldEvents: [
    { tick: 12, kind: "wake", agent: "clara" },
    ...[31, 31, 40].flatMap((value, i) => [
      { ...props, tick: 12 + i, kind: "balance" },
      { ...props, tick: 12 + i, kind: "verb", verb: "use", params: { thing: "phone", action: "check balance" },
        ok: true, round: i + 1, result: "Your account holds " + value + "." },
    ]),
  ] });
  const report: TimelineRun = { name: "shop", passed: true, packId: "check", ...observerTimeline(trace),
    missingEvidence: [], coverage: { checkedRules: 1, totalRules: 1, ratio: 1, noEvidence: [] }, failedGates: [] };
  await page.setContent(timelineHtml([report]));
  await page.locator("#metric").selectOption({ label: "Repeated balance checks" }, { timeout: 2500 });
  expect(await page.locator("#compare .value").textContent()).toContain("0/3");
  await page.locator("#metric").selectOption({ label: "Same display in consecutive responses" }, { timeout: 2500 });
  expect(await page.locator("#compare .value").textContent()).toContain("1/2");
  await page.locator("#query").fill("same account display");
  expect(await page.locator("#lead").textContent()).toContain("events 3 and 5");
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
});
