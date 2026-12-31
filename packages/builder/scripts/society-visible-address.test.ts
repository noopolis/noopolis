import { alsoAddressed } from "./society-speech-delivery.ts";
import { auditBehavior, buildBehaviorTrace, wakeParts } from "@noopolis/model";
import { expect, it } from "vitest";
import { setup } from "./society-autonomy-fixture.ts";
import { logWake, sensedSituation } from "./society-turn-evidence.ts";

const words = "I brought this for you.";

it("lets the person standing beside a direct offer distinguish who is being addressed", async () => {
  const { world, view, agents, autonomy } = setup();
  const observer = agents.find(a => a.id === "diego");
  if (!observer) throw Error("Missing observer");
  const notes: string[] = [];
  view.simTimeSec = 300;
  view.tick = 0;
  world.clock(0);
  const { heardDetails } = world.speak("lucia", words, "normal", "alma");
  world.speech.dialogue("lucia", words, heardDetails, (id, memo) => { if (id === "diego") notes.push(memo); });
  view.simTimeSec += 3;
  view.tick = 3;
  world.clock(3);
  const cue = "(to Alma Ruiz)";
  const parts = wakeParts(world.wakeInput("diego", { reach: [], posts: [], messages: 0 }));
  const current = sensedSituation(parts, world, observer, view);
  expect(current.heardLines.join(" ")).toContain(cue);
  expect(world.digest(world.of("diego").heard).join(" ")).toContain(cue);
  expect(world.of("diego").heard[0]).toMatchObject({ text: words, called: false });
  expect(world.of("alma").heard[0]).toMatchObject({ text: words, called: true });
  expect(world.digest(world.of("alma").heard).join(" ")).not.toContain(cue);
  expect(notes[0]).toContain(cue);
  const shown = await autonomy.enrichWake(observer, parts, "", "");
  const prompt = autonomy.formatDeltaWake(observer, parts, "", true);
  expect(prompt).toContain("Lucía Vega said: “I brought this for you.” " + cue);
  logWake(world, "diego", 3, prompt, shown);
  const audit = auditBehavior(buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: 1, durationSec: 60 }));
  expect(audit.conversation.prompts.errors).toEqual([]);
  expect(audit.review.overheard.entries).toMatchObject([{ person: "diego", targetShown: true }]);
});

it("keeps the recipient private at a distance, behind a door or during a cut-off line", () => {
  for (const condition of ["bystander away", "target away", "cut", "untargeted", "absent"]) {
    const { view, world } = setup();
    view.simTimeSec = 300;
    world.clock(1);
    if (condition === "bystander away") world.of("diego").spot = "bedroom";
    if (condition === "target away") world.of("alma").spot = "bedroom";
    const target = condition === "absent" ? "nico" : condition === "untargeted" ? undefined : "alma";
    world.speak("lucia", words + " It was a gift from my old school friend.", condition === "cut" ? "normal" : "shout", target);
    expect(world.of("diego").heard).toHaveLength(0);
    if (condition === "cut") {
      view.simTimeSec++;
      world.of("diego").outside = true;
      world.of("diego").spot = "bedroom";
      world.clock(2);
    }
    view.simTimeSec = 310;
    world.clock(3);
    const lines = world.of("diego").heard;
    expect(lines).toHaveLength(1);
    expect(world.digest(lines).join(" ")).not.toContain("(to ");
    expect(JSON.stringify(lines)).not.toMatch(/Alma Ruiz|Nico Costa/);
  }
});

it("alerts a second listener only after the sentence reaches them, without mislabelling them a bystander", () => {
  const { view, world, wakes } = setup();
  view.simTimeSec = 300;
  world.clock(1);
  const text = "Thanks, Diego. How are you doing, Alma?";
  world.speak("lucia", text, "normal", "diego");
  expect(wakes).toEqual([]);
  view.simTimeSec = 310;
  world.clock(2);
  for (const id of ["alma", "diego"]) {
    expect(wakes).toContain(id + ":called?");
    expect(world.of(id).heard[0]).toMatchObject({ text, called: true, band: "clear" });
    expect(world.of(id).heard[0]?.toward).toBeUndefined();
  }
  const trace = buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: 1, durationSec: 60 });
  expect(trace.speech[0]?.to).toBe("diego");
  expect(trace.speech[0]?.called?.sort()).toEqual(["alma", "diego"]);
  expect(auditBehavior(trace).review.overheard.clear).toBe(0);
});

it("retains third-person references as overheard speech and never infers a name in lost words", () => {
  for (const cut of [false, true]) {
    const { view, world, wakes } = setup();
    view.simTimeSec = 300;
    world.clock(1);
    world.speak("lucia", cut ? "Thanks, Diego. I will get all those things. What about you, Alma?" : "Thanks, Diego. How is Alma?", "normal", "diego");
    if (cut) {
      view.simTimeSec++;
      world.of("alma").outside = true;
      world.clock(2);
    }
    view.simTimeSec = 310;
    world.clock(3);
    const heard = world.of("alma").heard[0];
    expect(heard?.called).toBe(false);
    expect(heard?.toward?.id).toBe(cut ? undefined : "diego");
    if (cut) expect(heard?.text).not.toContain("Alma");
    expect(wakes.some(w => w.startsWith("alma:called"))).toBe(false);
  }
});

it("recognizes accents, avoids ambiguous names and does not summon a listed participant", () => {
  const target = "Julián Toledo", names = [target, "Sofía Vidal"];
  for (const line of ["Julian, what time?", "Right. Julián, what time?", "What time, Julian?"])
    expect(alsoAddressed(line, target, names)).toBe(true);
  for (const line of ["Julian's asleep.", "Ask Julian.", "I asked Ana, Julián, and Sara.", "Julian knows.", "Take it to Julian later."])
    expect(alsoAddressed(line, target, names)).toBe(false);
  expect(alsoAddressed("How are you, Julian?", target, [...names, "Julian Ibarra"])).toBe(false);
});

it("keeps a joint greeting audible to the second listener without turning quoted names into calls", () => {
  const { world, wakes } = setup();
  world.speak("lucia", "Good morning, Diego and Alma!", "normal", "diego");
  expect(wakes.toSorted()).toEqual(["alma:called", "diego:called"]);
  const names = ["Diego Ruiz", "Alma Ruiz"];
  expect(alsoAddressed("Hello Alma and Diego!", "Alma Ruiz", names)).toBe(true);
  expect(alsoAddressed("Hola Alma y Diego!", "Diego Ruiz", names)).toBe(true);
  expect(alsoAddressed("Hello Alma and Diego!", "Alma Ruiz", [...names, "Alma Polo"])).toBe(false);
  for (const words of ["I heard “Hello, Alma!”", "I saw Diego and Alma.", "She said «Diego, Alma!»"])
    expect(alsoAddressed(words, "Alma Ruiz", names), words).toBe(false);
});
