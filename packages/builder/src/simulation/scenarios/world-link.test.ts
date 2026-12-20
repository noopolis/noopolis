// Linked worlds on real cities: Amsterdam sends its weather to Berlin, one way, hourly. Each delivery is checked
// against the sender's own weather run, its receipt against the receiver's run, and the sender and an unrelated city
// against their inputs without the link.
import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import {
  allowLink, declineLink, incomingLink, linkDeliveries, linkedInput, linkProblem, parseLinks, passProbes, revokeLink, weatherWorld, withLink, withLinkState,
  type WorldLink,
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
  assert.equal(incomingLink({ links, allows: {}, received: {} }, "berlin"), undefined);
  assert.equal(incomingLink({ links: [{ ...link, state: "paused" }], allows: { berlin: ["amsterdam"] }, received: {} }, "berlin"), undefined);
  assert.equal(incomingLink({ links, allows: { berlin: ["amsterdam"] }, received: {} }, "berlin"), link);
  assert.equal(incomingLink({ links, allows: { berlin: ["amsterdam"] }, received: {} }, "amsterdam"), undefined);
  assert.equal(incomingLink({ links, allows: { berlin: ["amsterdam"] }, received: {} }, "paris"), undefined);
});

test("each hourly delivery is the sender's own weather at that minute, and differs from the receiver's", { timeout: 120_000 }, () => {
  const started = performance.now();
  const deliveries = linkDeliveries(engine, link, amsterdam);
  console.log("deliveries", deliveries.length, "ms", Math.round(performance.now() - started));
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
  const started = performance.now();
  const linked = linkedInput(engine, link, berlin, amsterdam);
  console.log("link ms", Math.round(performance.now() - started), "world bytes", berlin.world.length, "->", linked.world.length);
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
  const full = Date.now();
  for (let tick = 0; tick <= 362; tick++) {
    const step = session.step();
    for (const rule of receipts(step.events)) seen.push({ rule, tick: step.sample.tick, variables: step.sample.variables });
  }
  console.log("full receiver 1h ms", Date.now() - full);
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
  const state = { links: [link], allows: { berlin: ["amsterdam"] }, received: {} };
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
  assert.deepEqual(legacy, { links: [link], allows: {}, received: {} });
  assert.equal(incomingLink(legacy, "berlin"), undefined);
  const asked = withLink(parseLinks(null), link);
  assert.ok(typeof asked !== "string");
  assert.deepEqual(asked.allows, {});
  assert.equal(incomingLink(asked, "berlin"), undefined);
  const allowed = allowLink(asked, link.id);
  assert.equal(incomingLink(allowed, "berlin")?.id, link.id);
  // Revoking stops it and forgets where it started; the request stays for the receiver to accept again.
  const started = { ...allowed, links: allowed.links.map((each) => ({ ...each, from: 50 })) };
  const revoked = revokeLink(started, link.id);
  assert.equal(incomingLink(revoked, "berlin"), undefined);
  assert.deepEqual(revoked.links, [link]);
  assert.deepEqual(declineLink(revoked, link.id), { links: [], allows: {}, received: {} });
  // A pause and a resume start the link again at the receiver's next update.
  assert.deepEqual(withLinkState(started, link.id, "paused").links, [{ ...link, state: "paused" }]);
  assert.equal(parseLinks("{").links.length, 0);
});

test("a link that starts mid-run leaves the weather played as it was and changes it only with its next receipt", { timeout: 120_000 }, () => {
  // Berlin had played 200 ticks (50 minutes) when the link started: its next update is 04:00, tick 361.
  const linked = weatherOnly(linkedInput(engine, { ...link, from: 50 }, berlin, amsterdam)), plain = weatherOnly(berlin);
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
