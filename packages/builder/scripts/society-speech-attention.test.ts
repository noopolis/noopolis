import { expect, it } from "vitest";
import { logWake, sensedSituation } from "./society-turn-evidence.ts";
import { SPEECH_UNDERWAY, wakeParts } from "@noopolis/model";
import { verbTools } from "./society-verbs.ts";
import { mind, setup } from "./society-autonomy-fixture.ts";

it("paces speech by the line being heard and never cancels the concurrent physical task", () => {
  const { world, autonomy, view } = setup();
  view.simTimeSec = 300;
  autonomy.startTask("diego", "wash hands", 30);
  world.speak("lucia", "Could you please let me know if we still have the blue bag I used the other day for the shopping?", "normal", "diego");
  const end = world.of("lucia").said.at(-1)?.untilSec ?? 0;
  expect(end - 300).toBeGreaterThanOrEqual(5);
  view.simTimeSec = end - 1;
  expect(autonomy.selectWakes(1, new Set()).some(a => a.id === "diego")).toBe(false);
  expect(world.of("diego").heard).toHaveLength(0);
  expect(world.wakeInput("diego", { reach: [], posts: [], messages: 0 }).news.called).toBeUndefined();
  view.simTimeSec = end + 1;
  expect(autonomy.selectWakes(2, new Set()).some(a => a.id === "diego")).toBe(true);
  expect(world.wakeInput("diego", { reach: [], posts: [], messages: 0 }).news.called).toContain("blue bag");
  expect(autonomy.tasks.current("diego")?.action).toBe("wash hands");
  world.speak("diego", "Yes.", "normal", "lucia");
  expect(world.of("diego").said.at(-1)?.untilSec).toBe(view.simTimeSec + 1);
});

// A neighbor's unfinished sentence cannot freeze an unrelated decision or appear in an early prompt.
it("handles an urgent cue during other people’s conversation without exposing the unfinished words", async () => {
  const exercise = async (chat: boolean) => {
    const { view, world, autonomy, agents } = setup();
    view.simTimeSec = 300;
    const diego = agents.find(a => a.id === "diego");
    if (!diego) throw Error("Missing listener");
    for (const id of ["diego", "alma", "lucia"]) world.of(id).spot = "kitchen";
    autonomy.wake("diego", "emergency", 1);
    let next = 301, count = 0;
    const sent: { untilSec: number; tail: string }[] = [];
    for (let i = 0; i < 70; i++) {
      view.simTimeSec = 300 + i;
      world.clock(i);
      if (chat && view.simTimeSec === next && count < 8) {
        const speaker = count % 2 === 0 ? "lucia" : "alma";
        const tail = "marker" + count;
        world.speak(speaker, "The little cups are already over by the window and I brought the last one from the table " + tail + ".",
          "normal", speaker === "lucia" ? "alma" : "lucia");
        next = world.of(speaker).said.at(-1)?.untilSec ?? 0;
        sent.push({ untilSec: next, tail });
        count++;
      }
      if (!autonomy.selectWakes(i + 1, new Set()).some(s => s.id === "diego")) continue;
      const input = world.wakeInput("diego", { reach: [], posts: [], messages: 0 });
      const parts = wakeParts(input);
      const selected = await autonomy.enrichWake(diego, parts, "", "");
      for (const item of sent) if (item.untilSec > view.simTimeSec) {
        expect(JSON.stringify([input, selected, parts])).not.toContain(item.tail);
      }
      return i;
    }
    throw Error("The urgent cue never ran");
  };
  const quiet = await exercise(false);
  expect(quiet).toBeLessThan(10);
  expect(await exercise(true)).toBe(quiet);
});

const sentence = "My mother left the papers by the window, and we still need her book from the kitchen cupboard.";

it("makes the exact same words available to the read tool, memory, observer and wake only after speech", async () => {
  const { view, world, wakes } = setup();
  const notes: string[] = [];
  view.simTimeSec = 300;
  world.clock(1);
  const read = verbTools({
    mind, world, transport: { roomMessages: async () => ({ messages: [] }), send: async () => {} },
    networks: [], phoneRoom: () => "", goPlace: () => {}, board: () => {}, leave: () => {},
    acted: () => {}, said: () => {}, wake: () => {},
  }, "diego").find(t => t.name === "read");
  if (!read) throw Error("Missing read tool");
  const { heardDetails } = world.speak("lucia", sentence, "normal", "diego");
  world.speech.dialogue("lucia", sentence, heardDetails, (id, line) => notes.push(id + " " + line));
  world.speech.whenHeard(heardDetails, h => notes.push(h.agent + " recalled " + h.text));
  const end = world.of("lucia").said.at(-1)?.untilSec ?? 0;
  view.simTimeSec = end - 1;
  world.clock(2);
  expect(notes).toEqual(['lucia said "' + sentence + '"']);
  expect(wakes).toEqual([]);
  expect(world.record.some(e => e.kind === "heard")).toBe(false);
  expect(JSON.stringify(await read.execute("before", { from: "here" }))).not.toContain("cupboard");
  view.simTimeSec = end;
  world.clock(3);
  world.clock(3);
  expect(wakes).toEqual(["diego:called"]);
  expect(notes.filter(n => n.startsWith("diego"))).toEqual(['diego Lucía Vega said "' + sentence + '"', "diego recalled " + sentence]);
  expect(world.record.filter(e => e.kind === "heard" && e.agent === "diego")).toMatchObject([{ text: sentence }]);
  expect(JSON.stringify(await read.execute("after", { from: "here" }))).toContain(sentence);
  expect(world.of("diego").heard.at(-1)?.read).toBe(true);
});

it("loses the unheard tail in both sorts of memory and in the record when the listener leaves", () => {
  const { view, world, where } = setup();
  view.simTimeSec = 300;
  const notes: string[] = [];
  const { heardDetails } = world.speak("lucia", sentence, "normal", "diego");
  world.speech.dialogue("lucia", sentence, heardDetails, (id, line) => { if (id === "diego") notes.push(line); });
  world.speech.whenHeard(heardDetails, h => { if (h.agent === "diego") notes.push(h.text); });
  view.simTimeSec += 2;
  where.diego = { moving: true, to: "shop" };
  world.clock(2);
  view.simTimeSec += 12;
  world.clock(14);
  const receipt = world.of("diego").heard;
  expect(receipt).toMatchObject([{ band: "partial", text: expect.stringMatching(/^My mother .* \.\.\.$/) }]);
  expect(notes).toHaveLength(2);
  const rows = world.record.filter(e => e.agent === "diego" && e.kind === "heard");
  expect(rows).toMatchObject([{ interrupted: true, text: receipt[0]?.text }]);
  expect(JSON.stringify([receipt, notes, rows])).not.toContain("cupboard");
  expect(world.of("alma").heard.at(-1)?.text).toBe(sentence);
});

it("orders concurrent voices by completion when the tick skips ahead, and clears future lines on reset", () => {
  const { view, world } = setup();
  view.tick = 0;
  view.simSecondsPerTick = 2;
  world.clock(0);
  world.speak("lucia", sentence, "normal");
  world.speak("alma", "Right.", "normal");
  expect(world.of("diego").heard).toEqual([]);
  view.tick = 6;
  world.clock(6);
  expect(world.of("diego").heard.map(e => e.text)).toEqual(["Right.", sentence]);
  world.speak("alma", "From a different session.", "normal");
  view.tick = 0;
  world.clock(0);
  view.tick = 20;
  world.clock(20);
  expect(world.of("diego").heard.map(e => e.text)).toEqual(["Right.", sentence]);
});

it("exposes only an ongoing voice to an independent wake, without changing memory or forcing silence", async () => {
  const { world, agents, view, autonomy, wakes } = setup();
  const diego = agents.find(a => a.id === "diego");
  if (!diego) throw Error("missing listener");
  view.simTimeSec = 300;
  world.clock(1);
  world.speak("lucia", sentence, "normal", "alma");
  const first = world.of("lucia").said.at(-1);
  if (!first?.untilSec) throw Error("missing line");
  expect(world.speech.inProgress("diego")).toEqual([]);
  view.simTimeSec++;
  world.clock(2);
  expect(world.speech.inProgress("diego")).toEqual([first.line]);
  expect(world.speech.inProgress("nico")).toEqual([]);
  expect(world.speech.inProgress("lucia")).toEqual([]);
  const parts = wakeParts(world.wakeInput("diego", { reach: [], posts: [], messages: 0 }));
  const situation = sensedSituation(parts, world, diego, view);
  expect(situation.situation).toContain(SPEECH_UNDERWAY);
  expect(situation.heardLines).toEqual([]);
  const delivered = await autonomy.enrichWake(diego, parts, "", "");
  const prompt = autonomy.formatDeltaWake(diego, parts, "", true);
  logWake(world, diego.id, 2, prompt, delivered);
  expect(prompt).toContain(SPEECH_UNDERWAY);
  expect(prompt).not.toContain("cupboard");
  expect(world.record.at(-1)).toMatchObject({ kind: "wake", speakingLines: [first.line], heardLines: [] });
  expect(world.of("diego").heard).toHaveLength(0);
  expect(wakes).toEqual([]);
  world.speak("diego", "Wait!", "normal");
  expect(world.of("diego").said.at(-1)?.text).toBe("Wait!");
  view.simTimeSec = first.untilSec;
  world.clock(3);
  expect(world.speech.inProgress("diego")).toEqual([]);
  expect(world.of("diego").heard.at(-1)?.text).toBe(sentence);
});

it("drops the unheard tail when the speaker leaves, even if the listener stays", () => {
  const { world, view, where } = setup();
  view.simTimeSec = 300;
  world.speak("lucia", sentence, "normal", "diego");
  view.simTimeSec += 2;
  where.lucia = { moving: true, to: "shop" };
  expect(world.speech.inProgress("diego")).toEqual([]);
  world.clock(2);
  expect(world.of("diego").heard.at(-1)).toMatchObject({ band: "partial", text: expect.stringMatching(/^My mother .* \.\.\.$/) });
  expect(world.of("diego").heard.at(-1)?.text).not.toContain("cupboard");
});
