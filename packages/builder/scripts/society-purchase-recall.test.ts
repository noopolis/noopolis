import { expect, it } from "vitest";
import { wakeParts } from "@noopolis/model";
import { setup } from "./society-autonomy-fixture.ts";
import { groundedSituation, logWake } from "./society-turn-evidence.ts";
import { recentExperience } from "./society-continuity.ts";

const agent = "lucia", request = "Milk and bread. Maybe tea if they have any.", answer = "Got it, bread and tea.";
const label = "loose leaf tea";
function shopping() {
  const { clock, agents, world, view, where, autonomy } = setup();
  const person = agents.find(a => a.id === agent);
  if (!person) throw Error("Missing shopper");
  function at(t: number) {
    clock.minute = 480 + Math.floor(t / 60);
    Object.assign(view, { tick: t, simTimeSec: 28800 + t, simSecondsPerTick: 1 });
    world.speech.advance();
  }
  at(0);
  world.speak("diego", request, "normal", agent);
  at(10);
  const me = world.of(agent), heard = me.heard.at(-1);
  if (!heard) throw Error("Could not hear the order");
  heard.read = true;
  logWake(world, agent, 10, "Diego Ruiz said “" + request + "”", [heard]);
  world.speak(agent, answer, "normal", "diego");
  at(300);
  const goods = [{ label, count: 1, unitPrice: 5 }];
  world.log("bank", { agent, place: "shop", action: "pay basket in cash", goods, sum: 5 });
  world.addItem(agent, { id: "tea", kind: "goods", label, count: 1 });
  at(790);
  const self = me.said.at(-1);
  if (!self) throw Error("Missing reply");
  const recall = () => recentExperience(world, agent, view.minute);
  return { me, person, view, where, world, autonomy, at, goods, heard, recall, self };
}

it("brings back a purchase conversation in deliberation and on the compact home prompt without rewriting the request", async () => {
  const { at, world, view, person, autonomy, recall } = shopping();
  const parts = wakeParts(world.wakeInput(agent, { posts: [], messages: 0, reach: [] }));
  const situation = groundedSituation(parts, world, person, view);
  const heard = await autonomy.enrichWake(person, parts, "", "");
  const prompt = autonomy.formatDeltaWake(person, parts, "", true);
  for (const text of [situation, prompt]) {
    expect(text.split(request)).toHaveLength(2);
    expect(text).toContain("Diego Ruiz said “" + request + "”");
    expect(text).toContain("you replied “" + answer + "”");
  }
  logWake(world, agent, 790, prompt, heard, view);
  at(796);
  expect(recall()).not.toContain(request);
  at(895);
  world.speak("alma", "Want help with the groceries?", "normal", agent);
  at(905);
  expect(recall()).not.toContain(request);
  for (const entry of world.of(agent).heard) entry.read = true;
  at(970);
  expect(recall()).not.toContain(request);
  world.speak("alma", "Not yet. I'll check.", "normal", agent);
  at(980);
  expect(recall()).not.toContain(request);
  world.speak("alma", "Which ones go here?", "normal", agent);
  at(990);
  expect(recall()).toContain(request);
  logWake(world, agent, 990, recall(), [], view);
  at(1200);
  expect(recall()).not.toContain(request);
});

it("cannot manufacture a reminder from an unread, unclear, withdrawn or superseded request, a different speaker or an old session", () => {
  for (const stage of [
    ({ me }) => { me.items.length = 0; },
    ({ goods }) => { goods[0] = { label: "tea bags", count: 1, unitPrice: 5 }; },
    ({ heard }) => { heard.band = "partial"; },
    ({ heard }) => { heard.called = false; },
    ({ heard }) => { heard.read = false; },
    ({ self }) => { self.addressed = "Alma Ruiz"; },
    ({ self }) => { self.untilSec = 28800; },
    ({ self }) => { self.text = "I will check."; },
    ({ world }) => { world.log("session", {}); },
    ({ world }) => { world.log("phone-presented", { agent, from: "diego", text: "Forget that." }); },
    ({ world }) => { const event = world.record.find(e => e.kind === "bank"); if (event) event.agent = "diego"; },
    ({ world }) => { const event = world.record.find(e => e.kind === "say"); if (event) event.to = "alma"; },
    ({ where }) => { where[agent] = { place: "shop", moving: false }; },
    ({ world }) => { const event = world.record.find(e => e.kind === "wake"); if (event) event.text = "Not recorded."; },
    ({ world, at }) => { world.speak("diego", "Never mind, skip the tea.", "normal", agent); at(800); },
    ({ world, at }) => { world.speak("diego", "Actually, forget that.", "normal", agent); at(800); },
    ({ at }) => { at(10811); },
  ] satisfies ((args: ReturnType<typeof shopping>) => void)[]) {
    const sample = shopping();
    stage(sample);
    expect(sample.recall(), String(stage)).not.toContain("you replied “" + answer + "”");
  }
});
