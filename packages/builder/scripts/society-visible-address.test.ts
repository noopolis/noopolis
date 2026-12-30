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
