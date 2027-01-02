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
  const { view, world, where, delivered } = setup();
  view.simTimeSec = 300;
  const notes: string[] = [];
  const { heardDetails } = world.speak("lucia", sentence, "normal", "diego");
  world.speech.dialogue("lucia", sentence, heardDetails, (id, line) => { if (id === "diego") notes.push(line); });
  world.speech.whenHeard(heardDetails, h => { if (h.agent === "diego") notes.push(h.text); });
  expect(delivered).toEqual([]);
  view.simTimeSec += 2;
  where.diego = { moving: true, to: "shop" };
  world.clock(2);
  view.simTimeSec += 12;
  world.clock(14);
  const receipt = world.of("diego").heard;
  expect(receipt).toMatchObject([{ band: "partial", text: expect.stringMatching(/^My mother .* \.\.\.$/) }]);
  expect(delivered.filter(d => d.agent === "diego")).toMatchObject([{ band: "partial", text: receipt[0]?.text }]);
  expect(delivered.filter(d => d.agent === "alma")).toMatchObject([{ band: "clear", text: sentence }]);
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

it.each(["lucia", "diego"])("clips the words when %s crosses a closed door mid-sentence", async actor => {
  const { world, view } = setup();
  const notes: string[] = [];
  view.simTimeSec = 300;
  world.clock(1);
  const { heardDetails } = world.speak("lucia", sentence, "normal", "diego");
  world.speech.dialogue("lucia", sentence, heardDetails, (id, text) => { if (id === "diego") notes.push(text); });
  const tools = (id: string) => verbTools({
    mind, world, transport: { roomMessages: async () => ({ messages: [] }), send: async () => {} },
    networks: [], phoneRoom: () => "", goPlace: () => {}, board: () => {}, leave: () => {},
    acted: () => {}, said: () => {}, wake: () => {},
  }, id);
  view.simTimeSec += 2;
  world.clock(2);
  const go = tools(actor).find(t => t.name === "go");
  const read = tools("diego").find(t => t.name === "read");
  if (!go || !read) throw Error("Missing verbs");
  expect(JSON.stringify(await go.execute("during", { to: "bathroom" }))).toContain("walk into");
  expect(world.of("diego").heard).toMatchObject([{ band: "partial", untilSec: 302, text: expect.stringMatching(/^My mother .* \.\.\.$/) }]);
  const result = await read.execute("after", { from: "here" });
  expect(JSON.stringify(result)).toContain("My mother");
  view.simTimeSec += 12;
  world.clock(14);
  const receipts = world.record.filter(e => e.kind === "heard" && e.agent === "diego");
  expect(receipts).toMatchObject([{ band: "partial", interrupted: true, text: world.of("diego").heard[0]?.text }]);
  expect(notes).toHaveLength(1);
  expect(JSON.stringify([result, notes, receipts, world.of("diego").heard])).not.toContain("cupboard");
  if (actor === "diego") expect(world.of("alma").heard.at(-1)?.text).toBe(sentence);
});

it("retains words across a door when shouting still carries clearly or the last word has finished", () => {
  for (const volume of ["normal", "shout"] as const) {
    const { world, view } = setup();
    view.simTimeSec = 300;
    world.clock(1);
    world.speak("lucia", sentence, volume, "diego");
    const end = world.of("lucia").said.at(-1)?.untilSec ?? 0;
    view.simTimeSec = volume === "normal" ? end : 302;
    world.of("diego").spot = "bathroom";
    world.clock(2);
    view.simTimeSec = end + 1;
    world.clock(3);
    expect(world.of("diego").heard).toMatchObject([{ band: "clear", text: sentence }]);
  }
});

it("does not restore the end of a sentence on re-entry", () => {
  const { view, world } = setup();
  view.simTimeSec = 300;
  world.speak("lucia", sentence, "normal", "diego");
  view.simTimeSec += 2;
  world.of("diego").spot = "bathroom";
  world.clock(2);
  view.simTimeSec++;
  world.of("diego").spot = "kitchen";
  world.clock(3);
  view.simTimeSec += 12;
  world.clock(15);
  expect(world.of("diego").heard.map(e => e.text).join(" ")).not.toContain("cupboard");
});

it("lets a goodbye finish on the departure tick but clips longer lines at the next sample", () => {
  for (const text of ["Morning.", sentence]) {
    const { view, world, wakes } = setup();
    view.simTimeSec = 300;
    world.speak("lucia", text, "normal", "diego");
    world.of("diego").spot = "bathroom";
    world.speech.advance();
    expect(world.of("diego").heard).toEqual([]);
    expect(wakes.filter(w => w.startsWith("diego:"))).toEqual([]);
    view.simTimeSec++;
    world.clock(1);
    view.simTimeSec += 15;
    world.clock(16);
    expect(world.of("diego").heard).toMatchObject(text === sentence
      ? [{ band: "partial", text: expect.stringMatching(/^My mother/) }] : [{ band: "clear", text }]);
    expect(JSON.stringify(world.of("diego").heard)).not.toContain("cupboard");
  }
});
