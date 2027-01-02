import { expect, it } from "vitest";
import { wakeParts } from "@noopolis/model";
import { setup } from "./society-autonomy-fixture.ts";
import { recentExperience } from "./society-continuity.ts";
import { handoffTools } from "./society-handoff.ts";
import { groundedSituation, logWake } from "./society-turn-evidence.ts";

const agent = "diego", other = "alma", item = "festival poster";
const question = "All set for Saturday?", answer = "Just need the date.";

function exchange() {
  const { agents, world, view, where, clock, autonomy } = setup();
  const person = agents.find(a => a.id === agent);
  if (!person) throw Error("Missing worker");
  const hands = (id: string) => handoffTools({ world, wake() {}, acted() {} }, id, (p, k) => String(Reflect.get(p, k) ?? ""));
  const at = (tick: number) => {
    clock.minute = 480 + Math.floor(tick / 60);
    Object.assign(view, { tick, simTimeSec: 28800 + tick, simSecondsPerTick: 1 });
    world.speech.advance();
  };
  world.of(agent).spot = world.of(other).spot = "kitchen";
  at(1);
  world.addItem(other, { kind: "goods", label: item, id: "paper", count: 1 });
  hands(other).hand({ item, to: "@diego" });
  at(3);
  hands(agent).take({ item });
  at(80);
  hands(agent).hand({ item, to: "@alma" });
  world.speak(agent, question, "normal", other);
  at(84);
  hands(other).take({ item });
  world.speak(other, answer, "normal", agent);
  at(90);
  const heard = world.of(agent).heard.at(-1);
  if (!heard) throw Error("No response");
  heard.read = true;
  logWake(world, agent, 90, "Alma Ruiz said: “" + answer + "”", [heard]);
  at(530);
  return { world, person, view, where, at, autonomy, heard, recall: () => recentExperience(world, agent, view.minute) };
}

it("recalls a literal exchange once when the person is present after a pause, without inventing completion", async () => {
  const { world, person, view, autonomy, recall, at } = exchange();
  const parts = wakeParts(world.wakeInput(agent, { posts: [], messages: 0, reach: [] }));
  const situation = groundedSituation(parts, world, person, view);
  const heard = await autonomy.enrichWake(person, parts, "", "");
  const prompt = autonomy.formatDeltaWake(person, parts, "", true);
  for (const text of [situation, prompt]) {
    expect(text).toContain("you asked Alma Ruiz “" + question + "” and then heard “" + answer + "”");
    expect(text.split(question)).toHaveLength(2);
    expect(text).not.toContain("finished the poster");
  }
  logWake(world, agent, 530, prompt, heard, view);
  at(680);
  expect(recall()).not.toContain(question);
  expect(recentExperience(world, "lucia", view.minute)).not.toContain(question);
});

it("requires an actual return, a verified direct exchange and a still relevant partner", () => {
  for (const stage of [
    ({ heard }) => { heard.band = "partial"; },
    ({ heard }) => { heard.read = false; },
    ({ heard }) => { heard.called = false; },
    ({ heard }) => { heard.text = "Changed."; },
    ({ heard }) => { heard.startedSec = 28830; },
    ({ at }) => { at(120); },
    ({ at }) => { at(2000); },
    ({ where }) => { where[other] = { place: "shop", moving: false }; },
    ({ world }) => { world.of(other).spot = "bedroom"; },
    ({ world }) => { world.log("session", {}); },
    ({ world }) => { world.log("phone-presented", { agent, from: other, text: "Change of plans." }); },
    ({ world }) => { const row = world.record.find(e => e.kind === "wake"); if (row) row.heardLines = []; },
    ({ world }) => { const row = world.record.find(e => e.kind === "take"); if (row) row.item = "another item"; },
    ({ world }) => { const row = world.record.findLast(e => e.kind === "take"); if (row) row.transferId = "different"; },
    ({ world }) => { const row = world.record.findLast(e => e.kind === "say"); if (row) row.to = "lucia"; },
    ({ world }) => { const row = world.record.findLast(e => e.kind === "hand"); if (row) row.tick = 64; },
    ({ world, at }) => { world.speak(other, "Forget it.", "normal", agent); at(540); },
    ({ world, at }) => { world.speak(agent, "Never mind.", "normal", other); at(540); },
  ] satisfies ((s: ReturnType<typeof exchange>) => void)[]) {
    const sample = exchange();
    stage(sample);
    expect(sample.recall(), String(stage)).not.toContain(question);
  }
});

it("can connect the exchange across adjacent turns only when clock resolution supports it", () => {
  const { world, view, recall } = exchange();
  const row = world.record.findLast(e => e.kind === "hand");
  if (!row) throw Error("Missing handoff");
  row.tick -= 6;
  expect(recall()).toContain(question);
  view.simSecondsPerTick = 5;
  expect(recall()).not.toContain(question);
  view.simSecondsPerTick = undefined;
  expect(recall()).not.toContain(question);
});
