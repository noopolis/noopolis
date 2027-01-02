import { describe, expect, it } from "vitest";
import { bodyPrompt, mechanicalAction, narratorPrompt, narratorSystem, type AgentMindSpec, type Whereabouts, type WorldView } from "./society-bodies.ts";
import { narratorLine } from "./society-fake.ts";

const spec = (rules: AgentMindSpec["rules"]): AgentMindSpec => ({ id: "nora-lin", name: "Nora Lin", body: "mechanical", rules, voice: false, home: "home-1" });
const view = (where: Whereabouts = { place: "home-1", moving: false }, minute = 450): WorldView => ({
  time: "07:30",
  minute,
  places: [
    { id: "home-1", name: "Household 1", kind: "home" },
    { id: "east-market", name: "East Market", kind: "shop" },
    { id: "north-park", name: "North Park", kind: "park" },
  ],
  where: () => where,
});

describe("society bodies", () => {
  it("replays the same seeded choices and only names places the world has", () => {
    const run = (seed: string) => Array.from({ length: 24 }, (_, beat) => mechanicalAction(spec("stochastic"), view(), beat, seed));
    expect(run("evening")).toEqual(run("evening"));
    const goes = run("evening").filter((action) => action.kind === "go");
    expect(goes.length).toBeGreaterThan(0);
    for (const action of goes) expect(["home-1", "east-market"]).toContain(action.kind === "go" ? action.to : "");
  });

  it("never draws an errand to a shop outside its opening hours", () => {
    const late = { ...view({ place: "home-1", moving: false }, 1290) };
    late.places = late.places.map((place) => (place.id === "east-market" ? { ...place, hours: [[420, 1140]] as const } : place));
    const night = Array.from({ length: 24 }, (_, beat) => mechanicalAction(spec("stochastic"), late, beat, "evening"));
    expect(night.some((action) => action.kind === "go" && action.to === "east-market")).toBe(false);
    expect(night.some((action) => action.text.includes("East Market is closed until 07:00"))).toBe(true);
  });

  it("comes home for its household's meals, whatever the seeded draw", () => {
    const eater: AgentMindSpec = { ...spec("stochastic"), meals: [{ kind: "dinner", start: 1080, end: 1125 }] };
    const out = view({ place: "east-market", moving: false }, 1090);
    const actions = Array.from({ length: 8 }, (_, beat) => mechanicalAction(eater, out, beat, "evening"));
    expect(actions.every((action) => action.kind === "go" && action.to === "home-1")).toBe(true);
    const home = Array.from({ length: 8 }, (_, beat) => mechanicalAction(eater, view({ place: "home-1", moving: false }, 1090), beat, "evening"));
    expect(home.every((action) => action.kind === "wait")).toBe(true);
  });

  it("waits while walking and never sends an agent where it already is", () => {
    const walking = mechanicalAction(spec("deterministic"), view({ to: "east-market", moving: true }), 4, "a");
    expect(walking).toMatchObject({ kind: "wait", text: "keeps walking to East Market" });
    // A stop or hub the run does not list, and a room of a listed place, read in plain words, never as raw ids.
    expect(mechanicalAction(spec("deterministic"), view({ to: "hub-hackescher-markt", moving: true }), 4, "a").text).toBe("keeps walking");
    expect(mechanicalAction(spec("deterministic"), view({ place: "east-market/common", moving: false }), 4, "a").text).toBe("stays at East Market");
    const home = Array.from({ length: 16 }, (_, beat) => mechanicalAction(spec("stochastic"), view(), beat, "a"));
    expect(home.some((action) => action.kind === "go" && action.to === "home-1")).toBe(false);
    const routine = Array.from({ length: 16 }, (_, beat) => mechanicalAction(spec("deterministic"), view(), beat, "a"));
    expect(new Set(routine.map((action) => action.text))).toEqual(new Set(["stays at Household 1"]));
  });

  it("keeps a seeded body's day: off to work in the morning, home in the evening, a few minutes off the plan", () => {
    const worker: AgentMindSpec = { ...spec("stochastic"), day: [{ at: 510, to: "east-market" }, { at: 1050, to: "home-1" }] };
    const at = (minute: number, place: string) => mechanicalAction(worker, view({ place, moving: false }, minute), 0, "seed");
    expect(at(420, "home-1")).toMatchObject({ kind: "wait" });
    expect(at(540, "home-1")).toMatchObject({ kind: "go", to: "east-market" });
    expect(at(720, "east-market")).toMatchObject({ kind: "wait" });
    expect(at(1080, "east-market")).toMatchObject({ kind: "go", to: "home-1" });
  });

  it("keeps a seeded body within the rulebook: home while quiet hours hold, out of a shut place, never into one", () => {
    const at = (where: Whereabouts, civic: WorldView["civic"]): WorldView => ({ ...view(where), civic });
    const quiet = { rules: [], home: { "nora-lin": "Quiet hours" }, closed: {} };
    const out = mechanicalAction(spec("stochastic"), at({ place: "north-park", moving: false }, quiet), 3, "a");
    expect(out).toMatchObject({ kind: "go", to: "home-1", reason: "the rule Quiet hours says so" });
    const shut = { rules: [], home: {}, closed: { "east-market": "Market closes on Sundays" } };
    const inside = mechanicalAction(spec("stochastic"), at({ place: "east-market/common", moving: false }, shut), 3, "a");
    expect(inside).toMatchObject({ kind: "go", to: "home-1", reason: "East Market is closed by the rule Market closes on Sundays" });
    const run = Array.from({ length: 24 }, (_, beat) => mechanicalAction(spec("stochastic"), at({ place: "home-1", moving: false }, shut), beat, "evening"));
    expect(run.some((action) => action.kind === "go" && action.to === "east-market")).toBe(false);
    expect(run.some((action) => action.text.endsWith("East Market is closed"))).toBe(true);
    // Rules-only bodies are the world's routine, which the session compiles with the rules: the mind run leaves them be.
    expect(mechanicalAction(spec("deterministic"), at({ place: "north-park", moving: false }, quiet), 3, "a").kind).toBe("wait");
  });

  it("takes a seeded body to its group's meeting while it holds, and never into a place a rule shuts", () => {
    const at = (civic: WorldView["civic"]): WorldView => ({ ...view(), civic });
    const meet = { "nora-lin": { place: "east-market", text: "Neighbours' Circle meets at East Market until 11:30" } };
    expect(mechanicalAction(spec("stochastic"), at({ rules: [], home: {}, closed: {}, meet }), 3, "a"))
      .toMatchObject({ kind: "go", to: "east-market", reason: "Neighbours' Circle meets at East Market until 11:30" });
    const shut = mechanicalAction(spec("stochastic"), at({ rules: [], home: {}, closed: { "east-market": "Closed" }, meet }), 3, "a");
    expect(shut.kind === "go" && shut.to === "east-market").toBe(false);
  });

  it("narrates only what the prompt says about the world", () => {
    const prompt = narratorPrompt("07:31", { name: "Tomas Vega", role: "Student" }, "Household 1", { text: "walks to East Market" });
    expect(narratorLine(prompt)).toBe("At 07:31 Tomas walks from Household 1 to East Market.");
  });

  it("gives an LLM body its role, goal and instructions", () => {
    const prompt = bodyPrompt({ name: "Pica-4", role: "Editor", brief: "Publish the council story. Read each reporter's line and answer it." }, "Relay-3 @relay");
    expect(prompt).toContain("You are Pica-4, Editor, living in a city. Publish the council story. Read each reporter's line and answer it.");
    expect(prompt).toContain("Act with your verbs: read what is new, say things");
    expect(prompt).toContain("Address people aloud only when they are here.");
    expect(prompt).toContain("Contacts around the city: Relay-3 @relay.");
  });

  it("allows a familiar person to start a subject after a pause without requiring another turn of talk", () => {
    const prompt = bodyPrompt({ name: "Ada" }, "");
    expect(prompt).toContain("you can bring up something that matters to you or return to it after a pause");
    expect(prompt).toContain("Let a finished exchange end");
    expect(prompt).toContain("You do NOT have to reply to every remark");
    expect(prompt).toContain("Call `say` at most once");
  });

  it("puts the job, duties and schedule before wake instructions for an agent without a brief", () => {
    const plain = bodyPrompt({ name: "Ada" }, "");
    expect(plain).toMatch(/\bAda\b.*\bcity\b/i);
    const priority = plain.search(/\bjob\b.*\bduties\b.*\bschedule\b.*(?:come first|take priority)/i);
    expect(priority, "missing job, duties or schedule priority").toBeGreaterThanOrEqual(0);
    const wake = plain.search(/\bwake\b.*where you are/i);
    expect(wake, "wake location instructions must follow job priority").toBeGreaterThan(priority);
  });

  it("puts the profile's voice into everything said by or about the agent", () => {
    const soul = "# Dry wit\n\nSpeak in a dry, understated way.";
    const plain = bodyPrompt({ name: "Ada" }, "");
    const voiced = bodyPrompt({ name: "Ada", soul }, "");
    expect(plain).not.toContain("voice");
    expect(voiced).toBe(plain + "\n\nSpeak in your own voice:\n" + soul);
    expect(narratorSystem({})).not.toContain("Narrate in this voice");
    expect(narratorSystem({ soul: "  " })).toBe(narratorSystem({}));
    expect(narratorSystem({ soul })).toBe(narratorSystem({}) + "\n\nNarrate in this voice:\n" + soul);
  });
});

it("preserves identity and intentions when only one action fits the endpoint", () => {
  const person = { name: "Mo", age: 16, role: "Apprentice", brief: "Learn the trade.", story: "Grew up here.",
    parts: [{ name: "Hesitation", voice: "What if I fail?" }], soul: "Tends to mumble." };
  const native = bodyPrompt(person, "Sam @sam", "It is private.");
  const structured = bodyPrompt(person, "Sam @sam", "It is private.", true);
  for (const detail of ["Mo", "Apprentice", person.brief, person.story, "Hesitation (What if I fail?)", person.soul, "It is private.", "Sam @sam"])
    for (const prompt of [native, structured]) expect(prompt).toContain(detail);
  expect(native).toContain("Combine verbs");
  expect(structured).not.toContain("Combine verbs");
  expect(structured).toContain("You are Mo, age 16");
  expect(structured).toContain("Silence is ordinary");
  expect(structured).not.toMatch(/hand \+ say|say \+ go|Act with your verbs/);
});
