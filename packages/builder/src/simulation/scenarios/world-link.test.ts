// Linked worlds on real cities: Amsterdam sends its weather to Berlin, one way, hourly. Each delivery is checked
// against the sender's own weather run, its receipt against the receiver's run, and the sender and an unrelated city
// against their inputs without the link.
import { benchmarkTimer } from "../../../scripts/benchmark-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import {
  allowLink, declineLink, incomingLink, linkDeliveries, linkedInput, linkPlan, linkProblem, parseLinks, passProbes, revokeLink, spannedInput, weatherWorld,
  withLink, withLinkState, type LinkSpan, type WorldLink, type WorldLinks,
} from "../live/world-link.ts";
import { prepareSession, type SessionInput, type SimEvent } from "../live/index.ts";
import { amsterdamSociety, berlinSociety, parisSociety } from "../cities/index.ts";
import { loadEngine, must } from "../world/world-test-support.ts";

const engine = await loadEngine();
const amsterdam = must(prepareSession(amsterdamSociety()).input), berlin = must(prepareSession(berlinSociety()).input);
const link: WorldLink = { id: "wl1", source: "amsterdam", target: "berlin", carries: "weather", every: 60, state: "active" };
const receipts = (events: readonly SimEvent[]): string[] => events.filter((event) => event.kind === "rule.fired" && event.actor?.startsWith("link_wl1_")).map((event) => event.actor ?? "");
const weatherOnly = (input: SessionInput): SessionInput => {
  const settings = { ...input.settings };
  delete settings.populationDay;
  return { ...input, world: JSON.stringify(weatherWorld(input.world)), manifests: {}, settings: { ...settings, worldOnly: true }, organizationRoot: "", publicVariables: [], places: {} };
};
// One world of `ticks`, not open-ended.
const oneWorld = (input: SessionInput, ticks: number): SessionInput => {
  const settings = { ...input.settings };
  delete settings.passTicks;
  return { ...input, settings: { ...settings, ticks } };
};

test("links refuse a self link, a duplicate, a loop, a chain and a second sender", () => {
  const links = [link];
  assert.equal(linkProblem(links, link), undefined);
  assert.match(linkProblem(links, { ...link, id: "x", target: "amsterdam" }) ?? "", /itself/);
  assert.match(linkProblem(links, { ...link, id: "x" }) ?? "", /already linked/);
  assert.match(linkProblem(links, { ...link, id: "x", source: "berlin", target: "amsterdam" }) ?? "", /back the way/);
  assert.match(linkProblem(links, { ...link, id: "x", source: "paris" }) ?? "", /already receives/);
  assert.match(linkProblem(links, { ...link, id: "x", source: "berlin", target: "paris" }) ?? "", /cannot pass weather on/);
  assert.match(linkProblem(links, { ...link, id: "x", source: "paris", target: "amsterdam" }) ?? "", /cannot receive/);
  // Only an allowed, active link applies, and only to its receiver.
  assert.equal(incomingLink({ links, allows: {}, received: {}, runs: {} }, "berlin"), undefined);
  assert.equal(incomingLink({ links: [{ ...link, state: "paused" }], allows: { berlin: ["amsterdam"] }, received: {}, runs: {} }, "berlin"), undefined);
  assert.equal(incomingLink({ links, allows: { berlin: ["amsterdam"] }, received: {}, runs: {} }, "berlin"), link);
  assert.equal(incomingLink({ links, allows: { berlin: ["amsterdam"] }, received: {}, runs: {} }, "amsterdam"), undefined);
  assert.equal(incomingLink({ links, allows: { berlin: ["amsterdam"] }, received: {}, runs: {} }, "paris"), undefined);
});

test("each hourly delivery is the sender's own weather at that minute, and differs from the receiver's", { timeout: 120_000 }, () => {
  const timer = benchmarkTimer();
  const deliveries = linkDeliveries(engine, link, amsterdam);
  if (timer) console.log("deliveries", deliveries.length, "ms", Math.round(timer()));
  assert.equal(deliveries.length, 96);
  // The first at the start (02:29:45), then on Amsterdam's hour: 03:00 is tick 121, 04:00 tick 361.
  assert.equal(amsterdam.settings.startMinute, 149.75);
  assert.deepEqual(deliveries.slice(0, 3).map((delivery) => delivery.rule), ["link_wl1_t0", "link_wl1_t121", "link_wl1_t361"]);
  // The sender's own weather, played on its own: the reading at 05:00 is what it sends.
  const third = must(deliveries[3]);
  const own = engine.createSession(oneWorld(weatherOnly(amsterdam), third.sourceTick + 1));
  let variables: Record<string, number> = {};
  for (let tick = 0; tick <= third.sourceTick; tick++) variables = own.step().sample.variables;
  for (const [id, value] of Object.entries(third.values)) assert.equal(value, variables[id], id);
  assert.ok(Object.keys(third.values).length > 40);
  // Day two is the sender's second pass, seeded apart.
  assert.notDeepEqual(must(deliveries[24]).values, must(deliveries[0]).values);
});

test("the receiver gets each delivery exactly once, as a recorded receipt, and its own weather otherwise", { timeout: 600_000 }, () => {
  const timer = benchmarkTimer();
  const linked = linkedInput(engine, link, berlin, amsterdam);
  if (timer) console.log("link ms", Math.round(timer()), "world bytes", berlin.world.length, "->", linked.world.length);
  const deliveries = linkDeliveries(engine, link, amsterdam), probes = passProbes(engine, berlin, 4);
  assert.equal(new Set(probes).size, probes.length);
  // Nothing but weather crosses: every added rule sets a weather variable (or the link's own switch), and the
  // receiver's people, places, cohorts, messages and agents are its own.
  const before = JSON.parse(JSON.stringify(parse(berlin.world))) as Record<string, Record<string, unknown>>;
  const after = JSON.parse(linked.world) as Record<string, Record<string, unknown>>;
  const added = Object.entries(after["rules"] ?? {}).filter(([id]) => !(id in (before["rules"] ?? {})));
  assert.equal(added.length, deliveries.length + probes.length);
  for (const [, rule] of added) for (const action of (rule as { do: { action: string; variable: string }[] }).do)
    assert.ok(action.action === "variable:set" && /^(weather_|temperature$|link_on$)/.test(action.variable), JSON.stringify(action));
  for (const key of Object.keys(before)) if (!["variables", "generators", "rules"].includes(key)) assert.deepEqual(after[key], before[key], key);
  assert.deepEqual(linked.manifests, berlin.manifests);
  // The full receiving session, its first hour and a half: one receipt per hour, matching link, sender tick and payload.
  const session = engine.createSession(oneWorld(linked, 363));
  const seen: { rule: string; tick: number; variables: Record<string, number> }[] = [];
  const full = benchmarkTimer();
  for (let tick = 0; tick <= 362; tick++) {
    const step = session.step();
    for (const rule of receipts(step.events)) seen.push({ rule, tick: step.sample.tick, variables: step.sample.variables });
  }
  if (full) console.log("full receiver 1h ms", Math.round(full()));
  assert.deepEqual(seen.map((receipt) => receipt.rule), ["link_wl1_t0", "link_wl1_t121", "link_wl1_t361"]);
  seen.forEach((receipt, index) => {
    const sent = must(deliveries[index]);
    assert.equal(receipt.rule, sent.rule);
    for (const [id, value] of Object.entries(sent.values)) assert.equal(receipt.variables[id], value, id);
  });
  // Without the link, Berlin's weather at that hour is its own, not what Amsterdam sent.
  const alone = engine.createSession(oneWorld(weatherOnly(berlin), 363));
  let own: Record<string, number> = {};
  for (let tick = 0; tick <= must(seen[1]).tick; tick++) own = alone.step().sample.variables;
  const sent = must(deliveries[1]).values;
  assert.ok(Object.keys(sent).some((id) => own[id] !== sent[id]));
});

test("open-ended: day two takes day two's deliveries, and past the covered days the receiver's weather is its own", { timeout: 600_000 }, () => {
  const days = 5, linked = weatherOnly(linkedInput(engine, link, berlin, amsterdam)), plain = weatherOnly(berlin);
  const play = engine.playSession(linked), base = engine.playSession(plain);
  const seen: string[] = [];
  let lastDay: Record<string, number> = {}, lastPlain: Record<string, number> = {};
  for (let tick = 0; tick < days * 5760; tick++) {
    const step = play.step(), other = base.step();
    seen.push(...receipts(step.events));
    if (tick >= 4 * 5760 + 2000) { lastDay = step.sample.variables; lastPlain = other.sample.variables; }
  }
  assert.equal(seen.length, 96);
  assert.equal(new Set(seen).size, 96);
  // 03:00 on day two is tick 5881 on the session's count, from Amsterdam's second day.
  assert.deepEqual(seen, linkDeliveries(engine, link, amsterdam).map((delivery) => delivery.rule));
  assert.ok(seen.includes("link_wl1_t5881"));
  assert.equal(lastDay["link_on"], 0);
  for (const id of ["temperature", "weather_regime", "weather_wind", "weather_cover"]) assert.equal(lastDay[id], lastPlain[id], id);
});

test("the sender and an unrelated world are untouched, and pausing or disconnecting restores the receiver", () => {
  const paris = must(prepareSession(parisSociety()).input);
  const state = { links: [link], allows: { berlin: ["amsterdam"] }, received: {}, runs: {} };
  assert.equal(incomingLink(state, "amsterdam"), undefined);
  assert.equal(incomingLink(state, "paris"), undefined);
  assert.equal(must(prepareSession(amsterdamSociety()).input).world, amsterdam.world);
  assert.equal(must(prepareSession(parisSociety()).input).world, paris.world);
  assert.equal(incomingLink({ ...state, links: [{ ...link, state: "paused" }] }, "berlin"), undefined);
  assert.equal(incomingLink({ ...state, links: [] }, "berlin"), undefined);
});

test("only the receiver's own grant lets weather cross: the sender's request and an older build's permission do not", () => {
  // Builds before receiver consent saved the sender's own grant as `accepts`: it reads as no grant at all.
  const legacy = parseLinks(JSON.stringify({ links: [link], accepts: { berlin: ["amsterdam"] } }));
  assert.deepEqual(legacy, { links: [link], allows: {}, received: {}, runs: {} });
  assert.equal(incomingLink(legacy, "berlin"), undefined);
  const asked = withLink(parseLinks(null), link);
  assert.ok(typeof asked !== "string");
  assert.deepEqual(asked.allows, {});
  assert.equal(incomingLink(asked, "berlin"), undefined);
  const allowed = allowLink(asked, link.id);
  assert.equal(incomingLink(allowed, "berlin")?.id, link.id);
  // Revoking stops it; the request stays for the receiver to accept again.
  const revoked = revokeLink(allowed, link.id);
  assert.equal(incomingLink(revoked, "berlin"), undefined);
  assert.deepEqual(revoked.links, [link]);
  assert.deepEqual(declineLink(revoked, link.id), { links: [], allows: {}, received: {}, runs: {} });
  assert.deepEqual(withLinkState(allowed, link.id, "paused").links, [{ ...link, state: "paused" }]);
  assert.equal(parseLinks("{").links.length, 0);
});

test("a link that starts mid-run leaves the weather played as it was and changes it only with its next receipt", { timeout: 120_000 }, () => {
  // Berlin had played 200 ticks (50 minutes) when the link started: its next update is 04:00, tick 361.
  const linked = weatherOnly(spannedInput(engine, berlin, [{ link: "wl1", source: "amsterdam", every: 60, from: 50 }], { amsterdam })), plain = weatherOnly(berlin);
  const third = must(linkDeliveries(engine, link, amsterdam)[2]);
  const play = engine.createSession(oneWorld(linked, 400)), base = engine.createSession(oneWorld(plain, 400));
  const seen: { tick: number; rule: string }[] = [];
  for (let tick = 0; tick < 400; tick++) {
    const step = play.step(), other = base.step(), mine = step.sample.variables, own = other.sample.variables;
    seen.push(...receipts(step.events).map((rule) => ({ tick, rule })));
    const weather = Object.keys(own).filter((id) => /^(weather_|temperature)/.test(id));
    if (tick < 361) for (const id of weather) assert.equal(mine[id], own[id], `${id} at tick ${tick}`);
    if (tick === 361) for (const [id, value] of Object.entries(third.values)) assert.equal(mine[id], value, id);
  }
  assert.deepEqual(seen, [{ tick: 361, rule: "link_wl1_t361" }]);
});

test("a receiver's run keeps each span it took a link in, ends each once and with why, and starts again only when not played", () => {
  const asked = withLink(parseLinks(null), link);
  assert.ok(typeof asked !== "string");
  const allowed = allowLink(asked, link.id);
  // A fresh run takes the link from its start; asking again changes nothing.
  const fresh = linkPlan(allowed, "berlin", false);
  assert.deepEqual([fresh.changes, fresh.spans(7)], [true, [{ link: "wl1", source: "amsterdam", every: 60 }]]);
  const running: WorldLinks = { ...allowed, runs: { berlin: fresh.spans(0) } };
  assert.equal(linkPlan(running, "berlin", true).changes, false);
  // Each way a link stops, while the run plays, ends its span at the receiver's minute, once.
  const ends = (state: WorldLinks): LinkSpan[] => linkPlan(state, "berlin", true).spans(100);
  assert.deepEqual(ends(withLinkState(running, "wl1", "paused")), [{ link: "wl1", source: "amsterdam", every: 60, until: 100, cause: "paused" }]);
  assert.deepEqual(ends(revokeLink(running, "wl1")), [{ link: "wl1", source: "amsterdam", every: 60, until: 100, cause: "stopped" }]);
  assert.deepEqual(ends(declineLink(running, "wl1")), [{ link: "wl1", source: "amsterdam", every: 60, until: 100, cause: "disconnected" }]);
  // Declined before the run took in that the link was stopped or paused, it still ends with the reason that came first.
  const last = (state: WorldLinks): unknown => ends(parseLinks(JSON.stringify(declineLink(state, "wl1"))))[0]?.cause;
  assert.deepEqual([last(revokeLink(running, "wl1")), last(withLinkState(running, "wl1", "paused")), last(running)], ["stopped", "paused", "disconnected"]);
  const ended: WorldLinks = { ...withLinkState(running, "wl1", "paused"), runs: { berlin: ends(withLinkState(running, "wl1", "paused")) } };
  assert.equal(linkPlan(ended, "berlin", true).changes, false, "pausing again ends nothing more");
  // A resume opens a new span from the minute it resumed on.
  assert.deepEqual(linkPlan(withLinkState(ended, "wl1", "active"), "berlin", true).spans(200).at(-1), { link: "wl1", source: "amsterdam", every: 60, from: 200 });
  // A link never accepted never takes a span, so it never ends one.
  assert.deepEqual(linkPlan(asked, "berlin", true).spans(100), []);
  assert.deepEqual(parseLinks(JSON.stringify(ended)).runs, ended.runs);
});

test("pausing and resuming hand the weather back and forth once each, as events apart from receipts, and replay alike", { timeout: 180_000 }, () => {
  // Berlin's run took the link from its start, went back to its own weather at minute 100 (tick 400) when Amsterdam
  // paused, and took it again from minute 200 (tick 800).
  const spans: LinkSpan[] = [{ link: "wl1", source: "amsterdam", every: 60, until: 100, cause: "paused" }, { link: "wl1", source: "amsterdam", every: 60, from: 200 }];
  const input = oneWorld(weatherOnly(spannedInput(engine, berlin, spans, { amsterdam })), 900);
  const play = (): { events: { tick: number; rule: string }[]; on: number[]; temperature: number[] } => {
    const session = engine.createSession(input), events: { tick: number; rule: string }[] = [], on: number[] = [], temperature: number[] = [];
    for (let tick = 0; tick < 900; tick++) {
      const step = session.step();
      events.push(...step.events.filter((event) => event.kind === "rule.fired" && /^link_wl1_(t|local)/.test(event.actor ?? "")).map((event) => ({ tick, rule: event.actor ?? "" })));
      on.push(step.sample.variables["link_on"] ?? -1);
      temperature.push(step.sample.variables["temperature"] ?? NaN);
    }
    return { events, on, temperature };
  };
  const first = play();
  assert.deepEqual(first.events, [
    { tick: 0, rule: "link_wl1_t0" }, { tick: 121, rule: "link_wl1_t121" }, { tick: 361, rule: "link_wl1_t361" },
    { tick: 401, rule: "link_wl1_local_paused_r400" }, { tick: 841, rule: "link_wl1_t841" },
  ]);
  assert.deepEqual([first.on[400], first.on[401], first.on[840], first.on[841]], [1, 0, 0, 1]);
  // While linked the weather holds the last update; from the hand-back it is Berlin's own weather, tick for tick.
  assert.equal(first.temperature[399], first.temperature[362]);
  const plain = engine.createSession(oneWorld(weatherOnly(berlin), 900)), own: number[] = [];
  for (let tick = 0; tick < 900; tick++) own.push(plain.step().sample.variables["temperature"] ?? NaN);
  // The hand-back sets the receiver's own state on tick 401; values its world derives read the tick before, so they
  // catch up one tick later and from tick 403 every reading is its own.
  assert.notEqual(first.temperature[400], own[400]);
  assert.equal(first.temperature[401], own[401]);
  assert.ok(Math.abs((first.temperature[402] ?? NaN) - (own[402] ?? NaN)) < 0.01);
  assert.deepEqual(first.temperature.slice(403, 841), own.slice(403, 841));
  assert.deepEqual(play(), first, "a replay of the same run is the same run");
  // A span that ended before any update crossed never held the weather: nothing to hand back.
  assert.equal(spannedInput(engine, berlin, [{ link: "wl1", source: "amsterdam", every: 60, from: 40, until: 80, cause: "stopped" }], { amsterdam }).world, berlin.world);
});
