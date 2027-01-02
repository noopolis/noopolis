import { expect, it } from "vitest";
import { wakeParts } from "@noopolis/model";
import { setup } from "./society-autonomy-fixture.ts";
import { recentExperience } from "./society-continuity.ts";
import { earlierText } from "./society-earlier-text.ts";
import { receiveTexts, sendText } from "./society-phone.ts";
import { groundedSituation, logWake } from "./society-turn-evidence.ts";
import type { WorldEntry } from "./society-world.ts";

const answer = "Checked upstairs, no spare boxes or tape here.";
const cue = "Checking Diego for boxes.";
const me = "lucia", from = "diego", sender = "Diego Ruiz (@diego)";
const shown: WorldEntry = { kind: "phone-presented", agent: me, tick: 4, time: "08:00", minute: 480,
  from, sender, text: answer, messageId: "d1", via: "prompt", presentedSec: 4 };
const received = { ...shown, kind: "wake", text: "Text message from " + sender + ": “" + answer + "”" };
const said = { line: "s1", untilSec: 306, place: "home", text: cue, minute: 485 };
const line: WorldEntry = { kind: "say", agent: me, line: "s1", tick: 304, time: "08:05", minute: 485,
  text: cue, estimatedSpeechSec: 2 };
const history = [shown, received, line];

it("recalls only the recipient's own words and only once, excluding unsupported or superseded texts", () => {
  expect(earlierText(history, me, said, 306)).toBe(shown);
  expect(earlierText(history, me, { ...said, text: "Checking for tape and boxes." }, 606)).toBe(shown);
  expect(earlierText(history, me, { ...said, text: "Checking for boxes." }, 306)).toBeUndefined();
  expect(earlierText(history, from, said, 306)).toBeUndefined();
  for (const now of [305, 607]) expect(earlierText(history, me, said, now)).toBeUndefined();
  for (const items of [
    [shown, line], [{ ...shown, agent: "else" }, received, line], [{ ...shown, kind: "phone" }, received, line],
    [shown, { ...received, text: "Other words." }, line], [shown, received, { ...line, kind: "session" }, line],
    [shown, received, { ...shown, text: "Found some!" }, line], [...history, { ...shown, text: "Found some!" }],
    [...history, { ...received, tick: 306 }], [{ ...shown, messageId: "" }, received, line],
    [{ ...shown, presentedSec: 5 }, received, line],
  ]) expect(earlierText(items, me, said, 306)).toBeUndefined();
  expect(earlierText([{ ...shown, via: "read" }, line], me, said, 306)?.text).toBe(answer);
});

it("avoids a stale, clipped or merely polite quote", () => {
  const ask = { ...said, untilSec: 10804 };
  expect(earlierText(history, me, ask, 10804)).toBe(shown);
  expect(earlierText(history, me, ask, 10805)).toBeUndefined();
  for (const text of [answer.padEnd(121, "."), "Thanks, anything else?"]) {
    const entries = [{ ...shown, text, via: "read" }, line];
    expect(earlierText(entries, me, { ...said, text: cue + " Thanks. Anything?" }, 306)).toBeUndefined();
  }
});

it("brings a real inbox entry back to both the deliberation and decision after a related remark", async () => {
  const { world, view, agents, clock } = setup();
  const spec = agents.find(a => a.id === me);
  if (!spec) throw Error("Fixture missing");
  const step = (seconds: number) => {
    Object.assign(view, { tick: seconds, simTimeSec: 28800 + seconds });
    clock.minute = 480 + Math.floor(seconds / 60);
    world.speech.advance();
  };
  world.addItem(me, { id: "ph", label: "phone", count: 1, kind: "tool" });
  step(1);
  await sendText(world, from, me, answer, async () => undefined);
  step(4);
  const lines = await receiveTexts(world, { roomMessages: async () => ({
    messages: [{ from: { id: from }, parts: [{ text: answer }] }],
  }) }, me, { via: "prompt" });
  logWake(world, me, 4, lines.join(" "), []);
  step(500);
  world.speak(me, cue, "normal", "alma");
  step(520);
  expect(recentExperience(world, me, view.minute).split(answer)).toHaveLength(2);
  for (let i = 0; i < 8; i++) world.log("poured", { agent: me, item: "water", place: "flat" });
  const parts = wakeParts(world.wakeInput(me, { posts: [], messages: 0, reach: [] }));
  const situation = groundedSituation(parts, world, spec, view);
  for (const text of [situation, parts.news.join(" ")]) {
    expect(text.split(answer)).toHaveLength(2);
    expect(text).toContain("08:00 saw text from Diego Ruiz “" + answer + "” (text only, no attachments)");
  }
  logWake(world, me, 520, parts.news.join(" "), []);
  expect(recentExperience(world, me, view.minute)).not.toContain(answer);
  expect(recentExperience(world, "alma", view.minute)).not.toContain(answer);
});
