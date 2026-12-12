import assert from "node:assert/strict";
import { test } from "vitest";
import { BEAT_CAP, filmPace, filmPlan, GOLDEN_LEAD, LEAD, SHOT_CAP, STORY_CAP, storyFacts } from "./city-film-plan.ts";
import { groundedMessage } from "./city-film-messages.ts";
import type { FilmStory } from "./city-film-story.ts";

const cast = (first: string, surname = "Bakker") => ({ id: first.toLowerCase(), name: first + " " + surname, first });
const BAKKER: FilmStory = {
  family: "Bakker", home: { id: "home-bakker", name: "Bakker household", district: "De Wallen" },
  leaver: cast("Fatima"), mode: "Walk", depart: 20 * 60 + 10, minutes: 10,
  meet: { id: "cafe", name: "Café 't Mandje", use: "cafe" }, waiting: [cast("Marco"), cast("Jesse")], staying: [cast("Yara")],
};
const GOLDEN = 18 * 60 + 10;

test("the film tells its story in order: the city, the home, setting out, the family waiting, the walk, the meeting", () => {
  assert.deepEqual(filmPlan(BAKKER, "Amsterdam", { golden: GOLDEN }).map(s => s.id),
    ["opening", "home-descent", "home", "leave", "walk", "waiting", "beat", "arrive", "together", "finale"]);
  assert.deepEqual(filmPlan(BAKKER, "Amsterdam", { golden: GOLDEN, transit: false }).map(s => s.id),
    ["opening", "home-descent", "home", "leave", "walk", "waiting", "arrive", "together", "finale"]);
});

test("no shot outlasts its cap: a story moment may hold a shot to the story cap, the transit beat is a glance", () => {
  const shots = filmPlan(BAKKER, "Amsterdam", { golden: GOLDEN });
  for (const shot of shots) {
    assert.ok(shot.min > 0 && shot.min <= shot.max, shot.id);
    assert.ok(shot.max <= (shot.until ? STORY_CAP : SHOT_CAP), shot.id);
  }
  assert.ok(shots.find(s => s.id === "beat")!.max <= BEAT_CAP);
  // The whole film runs between one and three minutes.
  const least = shots.reduce((sum, s) => sum + s.min, 0), most = shots.reduce((sum, s) => sum + s.max, 0);
  assert.ok(least >= 60 && most <= 180, least + ".." + most);
});

test("the opening plays in golden light and the story a few minutes before the leaver sets out", () => {
  const [opening, , home] = filmPlan(BAKKER, "Amsterdam", { golden: GOLDEN });
  assert.deepEqual(opening?.at, { minute: GOLDEN - GOLDEN_LEAD, label: "Amsterdam" });
  assert.deepEqual(home?.at, { minute: BAKKER.depart - LEAD, label: "Later that evening" });
  assert.equal(home?.enter, "cut");
  // A story in golden hour itself opens just before it, without a jump back in time.
  const early = filmPlan({ ...BAKKER, depart: GOLDEN - 5 }, "Amsterdam", { golden: GOLDEN });
  assert.ok(early[0]!.at!.minute < early[2]!.at!.minute);
  assert.equal(early[2]!.at!.label, "Amsterdam");
  // A morning story opens in the morning's low sun, just before it, and says so.
  const morning = filmPlan({ ...BAKKER, depart: 8 * 60 }, "Amsterdam", { golden: GOLDEN });
  assert.deepEqual([morning[0]!.at!.minute, morning[0]!.caption, morning.at(-1)!.caption],
    [8 * 60 - LEAD - 2, "The morning sun is low over Amsterdam.", "The morning goes on over Amsterdam."]);
  // Before golden hour the opening waits for it; past it, the clock never goes round the day to find it again.
  assert.equal(filmPlan(BAKKER, "Amsterdam", { golden: GOLDEN, now: 17 * 60 })[0]!.at!.minute, GOLDEN - GOLDEN_LEAD);
  assert.equal(filmPlan(BAKKER, "Amsterdam", { golden: GOLDEN, now: 19 * 60 })[0]!.at!.minute, BAKKER.depart - LEAD - 2);
});

test("the messages go between the family, each from its facts, with an authored line that names no one else", () => {
  const shots = filmPlan(BAKKER, "Amsterdam", { golden: GOLDEN }), said = shots.filter(s => s.message);
  assert.deepEqual(said.map(s => [s.id, s.message!.from.first]), [["leave", "Fatima"], ["waiting", "Marco"], ["arrive", "Yara"], ["together", "Fatima"]]);
  const facts = storyFacts(BAKKER, "Amsterdam");
  for (const { message } of said) {
    assert.deepEqual(message!.facts, facts);
    // The authored line passes the same check a model's line must (city-film-messages.test.ts).
    assert.equal(groundedMessage(message!.authored, message!), message!.authored);
    assert.ok(message!.avoid.includes(message!.from.first));
  }
});

test("the facts say why the family is there and what happens there, and a line must carry such a detail", () => {
  const story: FilmStory = { ...BAKKER, leaver: { ...cast("Greet", "Jansen"), role: "Verger" }, waiting: [{ ...cast("Wim", "Jansen"), role: "Church volunteer" }],
    staying: [], meet: { id: "oude-kerk", name: "Oude Kerk", use: "temple", about: "The oldest church in the city: services and organ recitals. Open daily." } };
  const facts = storyFacts(story, "Amsterdam");
  assert.ok(facts.includes("Greet is a verger at Oude Kerk.") && facts.includes("Wim is a church volunteer at Oude Kerk."));
  assert.ok(facts.includes("Oude Kerk is the oldest church in the city: services and organ recitals."));
  const reply = filmPlan(story, "Amsterdam", { golden: GOLDEN }).find(s => s.id === "waiting")!.message!;
  assert.match(reply.ask, /where you are a church volunteer/);
  // The authored fallback carries the same kind of detail, and passes the same check.
  const plan = filmPlan(story, "Amsterdam", { golden: GOLDEN }), line = (id: string) => plan.find(s => s.id === id)!.message!;
  assert.deepEqual(["leave", "waiting", "together"].map(id => line(id).authored), ["Leaving home now for my verger work at Oude Kerk.",
    "I am here at Oude Kerk for my church volunteer work. See you here, Greet!", "Made it to Oude Kerk. With Wim now, ready for my verger work."]);
  for (const id of ["leave", "waiting", "together"]) assert.equal(groundedMessage(line(id).authored, line(id)), line(id).authored);
  assert.equal(groundedMessage("I am waiting here, and I will see you soon.", reply), null);
  assert.equal(groundedMessage("I'm at the church, the organ recitals start soon. See you, Greet!", reply), "I'm at the church, the organ recitals start soon. See you, Greet!");
  // A guidebook line or the facts read back is no message.
  for (const line of ["Oude Kerk is the oldest church in the city.", "The oldest church in the city, with services and recitals.",
    "I am here. The oldest church in the city: services and organ recitals!", "the oldest church, a quiet nave.",
    // Nor is someone already there on their way, or a line about another as if from outside.
    "Walking to Oude Kerk for my church volunteer work.", "I'm at the church. Greet is here, see you!"])
    assert.equal(groundedMessage(line, reply), null, line);
});

test("the pace brings a moment into the seconds left, within a slow and a fast bound", () => {
  assert.equal(filmPace(10, 10), 60);
  assert.equal(filmPace(1, 60, 3), 3);
  assert.equal(filmPace(600, 1, 3, 90), 90);
  assert.equal(filmPace(-2, 10, 4), 4);
});
