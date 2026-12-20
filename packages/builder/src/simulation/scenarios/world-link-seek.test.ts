import assert from "node:assert/strict";
import { test } from "vitest";
import { prepareSession, spannedInput, type LinkSpan, type LiveStep, type SessionInput } from "../live/index.ts";
import { amsterdamSociety, berlinSociety } from "../cities/index.ts";
import { loadEngine, must } from "../world/world-test-support.ts";

const engine = await loadEngine();
const amsterdam = must(prepareSession(amsterdamSociety()).input), berlin = must(prepareSession(berlinSociety()).input);
// Berlin took Amsterdam's weather from its start and went back to its own at minute 100 (tick 400) when Amsterdam paused.
const spans: LinkSpan[] = [{ link: "wl1", source: "amsterdam", every: 60, until: 100, cause: "paused" }];
const input: SessionInput = spannedInput(engine, berlin, spans, { amsterdam });
const linkRules = (step: LiveStep): [string, number][] => step.events
  .filter((event) => event.kind === "rule.fired" && /^link_wl1_(t|local)/.test(event.actor ?? ""))
  .map((event) => [event.actor ?? "", event.payload.tick ?? step.frame.tick]);
const weather = (step: LiveStep): number[] => ["temperature", "weather_cloud", "link_on"].map((id) => step.sample.variables[id] ?? NaN);

test("a coarse jump over a link's updates and its hand-back fires each once, on its own tick, with the same weather", { timeout: 180_000 }, () => {
  const played = engine.createSession(input), heard: [string, number][] = [];
  let last: LiveStep | undefined;
  while (played.tick < 450) { last = played.step(); heard.push(...linkRules(last)); }
  assert.deepEqual(heard, [["link_wl1_t0", 0], ["link_wl1_t121", 121], ["link_wl1_t361", 361], ["link_wl1_local_paused_r400", 401]]);
  // The same run in coarse chunks whose edges fall on either side of each rule's tick.
  const jumped = engine.createSession(input), seen: [string, number][] = [];
  let landing: LiveStep | undefined;
  for (const to of [100, 361, 362, 401, 402, 450]) { landing = must(jumped.seekCoarse)(to); seen.push(...linkRules(landing)); }
  assert.deepEqual(seen, heard, "each receipt and the hand-back once, at the tick it fired in play");
  assert.equal(must(landing).frame.tick, must(last).frame.tick);
  assert.deepEqual(weather(must(landing)), weather(must(last)), "the same weather and link state after the jump");
});
