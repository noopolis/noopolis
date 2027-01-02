import { expect, test } from "vitest";
import { asides, ownAsides } from "./personal-asides.ts";
import { freeTime } from "./personal-free.ts";
import { atEase } from "./personal-light.ts";
import { lifeScore, pulls } from "./personal-life.ts";
import { flat, tool } from "./personal-flat-fixture.ts";
import { returnTrip } from "./personal-return.ts";
import { personalChoice } from "./personal-choice.ts";
import { societyFixture } from "./personal-life-fixture.ts";
import { postActs } from "./personal-post.ts";
import { rulesOf } from "./society-rules.ts";
import type { HomeTask } from "./society-task-state.ts";
import type { PersonalFacts } from "./personal-types.ts";
import { hash } from "./society-bodies.ts";

const draw = (key: string) => hash("free/" + key) / 4294967296;
const persona = { sociability: .5, diligence: .5, openness: .5, habit: "tea", tastes: {} };
const home = (together = true) => societyFixture("I want a calm day.", undefined, together);

test("somebody who has nothing due has an act at hand, in every room", () => {
  for (const room of ["kitchen", "living room", "bedroom"]) {
    const h = home();
    h.w.of("Alex").spot = h.w.of("Sam").spot = room;
    h.later(3 * 3600);
    const acts = h.facts().legal.filter(o => o.goal.startsWith("free/") && o.verb === "use");
    expect(acts.length).toBeGreaterThan(0);
    expect(acts.every(o => o.session?.easy && o.session.open)).toBe(true);
  }
});
test("being near somebody one likes is a reason of its own, and needs that person in sight", () => {
  const near = (together: boolean) => home(together).facts().legal.find(o => o.goal === "free/near" && o.verb === "use");
  expect(near(true)?.session).toMatchObject({ with: "Sam", action: "sit with Sam" });
  expect(near(false)).toBeUndefined();
});
test("appeal fades while an act goes on and returns afterwards, at an own rate", () => {
  const f = freeTime({ id: "a", name: "A" } as never, persona, draw);
  f.remember({ verb: "use", params: { thing: "tv", action: "watch" }, goal: "watch", drive: "curiosity", finish: true, requiresSec: 3600 }, 0, true);
  expect(f.level("watch", 600)).toBeLessThan(f.level("watch", 3000));
  f.remember({ verb: "use", params: { thing: "tv", action: "watch" }, goal: "watch", drive: "curiosity", finish: true, requiresSec: 3600 }, 3600, false);
  expect(f.level("watch", 3600)).toBeGreaterThan(.3);
  expect(f.level("watch", 6 * 3600)).toBeLessThan(.15);
  const other = freeTime({ id: "b", name: "B" } as never, persona, key => draw("other/" + key));
  other.remember({ verb: "use", params: { thing: "tv", action: "watch" }, goal: "watch", drive: "curiosity", finish: true, requiresSec: 3600 }, 0, true);
  expect(other.level("watch", 600)).not.toBe(f.level("watch", 600));
});
test("the same act is worth less after much of it", () => {
  const h = home(), f = h.facts(), o = f.legal.find(x => x.goal === "free/rest" && x.verb === "use")!;
  const score = (had: number) => personalChoice({ ...f, legal: [o], leisure: { free: 0, finished: [], bored: false, had: { "free/rest": had } } }, 1, { mode: "plain" }).ranked[0]!.score;
  expect(score(.6)).toBeCloseTo(score(0) - 3);
});
test("a light act ends for a real reason, work does not, and the same reason waits before it counts again", () => {
  const f = freeTime({ id: "a", name: "A" } as never, persona, draw), facts = (now: number, bladder: number) => ({ now, care: { bladder } }) as unknown as PersonalFacts;
  const tv = { action: "watch" } as HomeTask, laptop = { action: "use laptop" } as HomeTask;
  expect(atEase({ action: "sit back", easy: true } as HomeTask)).toBe(true);
  expect(f.stirs(facts(0, .5), tv)).toBeUndefined();
  expect(f.stirs(facts(0, .9), laptop)).toBeUndefined();
  expect(f.stirs(facts(0, .9), tv)).toBe("needed the toilet");
  expect(f.stirs(facts(60, .9), tv)).toBeUndefined();
});
test("small acts belong to the long one and come at an own pace", () => {
  const task = { taskId: "t", action: "read", startedSec: 0, durationSec: 1800 } as HomeTask;
  const run = (who: string) => { const a = asides(k => draw(who + k)), out: string[] = []; for (let t = 0; t < 1800; t++) { const x = a(t, task, .2, []); if (x) out.push(t + " " + x.action); } return out; };
  const a = run("a"), b = run("b");
  expect(a.length).toBeGreaterThan(5);
  expect(a.length).toBeLessThan(60);
  expect(a.some(x => /turn a page/.test(x))).toBe(true);
  expect(a).not.toEqual(b);
  expect(run("a")).toEqual(a);
});
test("only the newest version has it, older recordings keep their rules", () => {
  expect(rulesOf().free).toBe(true);
  expect(rulesOf(22).free).toBe(false);
  expect([rulesOf().things, rulesOf(42).things, rulesOf(42).exact]).toEqual([true, false, true]);
  expect([rulesOf().glances, rulesOf(23).glances, rulesOf(23).free]).toEqual([true, false, true]);
  expect(rulesOf(20).free).toBe(false);
});
test("a small job at a post needs a thing that is there, and nothing is made up from the trade", () => {
  const thermometer = { label: "thermometer", kind: "tool", count: 1 }, masks = { label: "surgical masks", kind: "goods", count: 20 };
  expect(postActs([thermometer, masks], ["On the desk: a pocketbook and the 107 call log."], "desk", false))
    .toEqual(["go through the call log", "look something up in the pocketbook", "clean the thermometer", "count the surgical masks", "look towards the door"]);
  expect(postActs([], [], "desk", false)).toEqual(["look towards the door"]);
  expect(postActs([], [], "checkout", true)).toContain("count the change");
  expect(postActs([], [], "bakery", true)).toContain("straighten the shelf");
});
test("after a while at home somebody rests somewhere, and does not stand and wait", () => {
  const h = home(false), pause = () => h.facts().legal.find(o => o.verb === "wait")!;
  h.w.of("Alex").spot = "living room";
  pause();
  h.later(900);
  expect(pause().params.for).toBeUndefined();
  const f = h.facts(), worth = personalChoice(f, 1, { mode: "plain" }).ranked, of = (goal: string, verb: string) => worth.find(r => r.option.goal === goal && r.option.verb === verb)!.score;
  expect(of("free/rest", "use")).toBeGreaterThan(of("pause", "wait"));
});
test("only one part counts how much somebody has had: after hours a rest is worth as much as before", () => {
  const h = home(false), rest = () => h.facts().legal.find(x => x.goal === "free/rest" && x.verb === "use")!, taste = () => h.facts().persona.tastes["free/rest"]!;
  h.w.of("Alex").spot = "living room";
  const before = taste();
  for (let n = 0; n < 6; n++) { h.memory.remember(h.w, h.view, rest(), h.w.seconds(), undefined, true, 60); h.later(1200); h.facts(); }
  h.later(6 * 3600);
  expect(taste()).toBeCloseTo(before);
});
test("what presses and can be done now weighs on a light act with the weight of the own record, work is left alone", () => {
  const h = home(), f = h.facts(), rest = f.legal.find(x => x.goal === "free/rest" && x.verb === "use")!, pull = { aim: "aim-9", want: 4, time: .8, worry: "worry-1", weight: 2 };
  const act = { ...rest, goal: "life/aim-9", life: pull }, life = { pulls: [pull], known: {}, avoid: [], seek: [], done: [] };
  const burden = (o: typeof rest, legal: PersonalFacts["legal"]) => { let sum = 0; lifeScore({ ...f, life, legal }, o, (fact, points) => { if (/on my mind/.test(fact)) sum += points; }); return sum; };
  expect(burden(rest, [rest, act])).toBeCloseTo(-.8 - 2 * pulls.gravity);
  expect(burden(rest, [rest])).toBe(0);
  const laptop = { verb: "use" as const, params: { thing: "desk", action: "use laptop" }, goal: "laptop", drive: "duty" as const, finish: true };
  expect(burden(laptop, [laptop, act])).toBe(0);
});
test("an own aim can call somebody up from a film once, a second one counts for itself", () => {
  const f = freeTime({ id: "a", name: "A" } as never, persona, draw), at = (now: number) => ({ now }) as unknown as PersonalFacts, tv = { action: "watch" } as HomeTask;
  expect(f.stirs(at(0), tv)).toBeUndefined();
  expect(f.stirs(at(0), tv, "aim-1")).toBe("had something to do");
  expect(f.stirs(at(60), tv, "aim-1")).toBeUndefined();
  expect(f.stirs(at(60), tv, "aim-2")).toBe("had something to do");
});
test("after a meal somebody still goes back to the book, older versions forget it sooner", async () => {
  for (const [rules, back] of [[undefined, true], [22, false]] as const) {
    const m = flat({ items: [tool("paperback book")] }, {}, true, rules);
    m.world.of("ana").spot = "living room";
    await m.act("ana", "use", { thing: "book", action: "read for 15 min" });
    const later = (t: number) => { m.view.simTimeSec = 32400 + t; m.world.clock(t); };
    later(120);
    m.tasks.interrupt("ana", "got hungry");
    m.world.of("ana").spot = "kitchen";
    later(120 + 1200);
    expect(!!returnTrip(m.world, "ana", ["living room"], .5)).toBe(back);
  }
});
test("a glance says whom it is for, by id", () => {
  const task = { taskId: "t", action: "read", startedSec: 0, durationSec: 7200 } as HomeTask, a = asides(draw), all = [];
  for (let t = 0; t < 7200; t++) { const x = a(t, task, .2, [{ id: "sam-2", name: "Sam" }]); if (x) all.push(x); }
  const glances = all.filter(x => x.action.startsWith("glance"));
  expect(glances.length).toBeGreaterThan(0);
  expect(glances.every(x => x.action === "glance at Sam" && x.to === "sam-2")).toBe(true);
  expect(all.filter(x => !x.action.startsWith("glance")).every(x => x.to === undefined)).toBe(true);
});
test("small acts are a few own habits, far apart and at uneven times, only a page turns again and again", () => {
  const run = (who: string, action: string) => { const a = ownAsides(k => draw(who + k)), all: [number, string][] = [];
    for (let t = 0; t < 14400; t++) { const x = a(t, { taskId: "t", action, startedSec: 0, durationSec: 14400 } as HomeTask, .2, []); if (x) all.push([t, x.action]); } return all; };
  const films = ["a", "b", "c", "d", "e", "f"].map(who => run(who, "watch"));
  for (const all of films) {
    expect(all.length).toBeGreaterThan(6);
    expect(all.length).toBeLessThan(60);
    expect(new Set(all.map(x => x[1])).size).toBeLessThan(5);
    for (const [t, action] of all) expect(all.filter(x => x[1] === action && x[0] > t && x[0] - t < 1080)).toEqual([]);
    const gaps = all.slice(1).map((x, i) => x[0] - all[i]![0]);
    expect(Math.max(...gaps)).toBeGreaterThan(600);
  }
  expect(new Set(films.map(all => [...new Set(all.map(x => x[1]))].sort().join())).size).toBeGreaterThan(3);
  expect(run("a", "read").filter(x => x[1] === "turn a page").length).toBeGreaterThan(60);
  expect(run("a", "watch")).toEqual(films[0]);
});
const film = (h: ReturnType<typeof societyFixture>) => { h.w.of("Alex").spot = "living room"; h.w.activeTasks.set("Alex", { agent: "Alex", taskId: "film", place: "flat", room: "living room", prop: "tv", action: "watch", startedSec: h.w.seconds(), durationSec: 3600 }); h.facts(); return h.memory.own!.calls(); };
const evening = (act: string, more = {}) => societyFixture("Mend the coat at nine.", undefined, false, { aims: [{ quote: "Mend the coat at nine.", kind: "do", act, when: { quote: "at nine", at: "09:00" }, ...more }] });
test("an aim whose time has come calls somebody up from a film, and only when its act is really open", () => {
  expect(film(evening("mend the coat"))).toBe("aim-1");
  // The ordinary day serves reading. There is no own act that could follow the call.
  expect(film(evening("read the book", { serves: "read" }))).toBeUndefined();
  expect(film(societyFixture("I want a calm day.", undefined, false))).toBeUndefined();
  const h = evening("mend the coat");
  h.w.activeTasks.set("Alex", { agent: "Alex", taskId: "w", place: "flat", room: "kitchen", prop: "table", action: "write", startedSec: h.w.seconds(), durationSec: 3600 });
  h.facts();
  expect(h.memory.own!.calls()).toBeUndefined();
});
