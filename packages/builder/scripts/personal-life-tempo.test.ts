import { expect, test } from "vitest";
import { societyFixture } from "./personal-life-fixture.ts";
import { inOwnVoice, namedTime, post, seenAs } from "./personal-life-tempo.ts";
import { dayWork, lifeMind } from "./personal-life.ts";
import type { SavedAim } from "./personal-life-saved.ts";
import { pieceOf } from "./personal-life-steps.ts";

const act = (goal: string) => { const { profile, life } = societyFixture(goal); return pieceOf(profile, life.aims[0]!, () => .5); };

test("a time that the person named is the time the act takes", () => {
  expect(namedTime("sit down for ten minutes")).toBe(600);
  expect(namedTime("have a quiet hour with the radio")).toBe(3600);
  expect(namedTime("walk for half an hour")).toBe(1800);
  expect(namedTime("rub the hand every hour")).toBeUndefined();
  expect(namedTime("polish the brass compass")).toBeUndefined();
  expect(act("Stretch the sore back for twenty minutes.")).toMatchObject({ seconds: 1200, rounds: 1 });
});
test("an act is named as others see it", () => {
  expect(seenAs("make Inés laugh before the hearing")).toBe("try to make Inés laugh");
  expect(seenAs("get Dad to laugh")).toBe("try to make Dad laugh");
  expect(seenAs("make sure Alma has practised the reading")).toBe("check on Alma");
  expect(seenAs("have a word with Diego")).toBe("talk quietly with Diego");
  expect(seenAs("have a proper breakfast for once")).toBe("have a proper breakfast");
  expect(seenAs("make a shelf for the jars")).toBe("make a shelf for the jars");
});
test("groceries are bought by the errands alone", () => {
  expect(act("Buy milk and bread.")).toBeUndefined();
  expect(act("Fetch the eggs.")).toBeUndefined();
  expect(act("Fetch the ladder.")).toMatchObject({ label: "fetch the ladder" });
});
test("a piece of work lasts minutes, and many things take more than one sitting", () => {
  const one = act("Glue the handle of the jug.")!, many = act("Sort twelve boxes of letters.")!;
  expect(one.seconds).toBeGreaterThanOrEqual(240);
  expect(many.rounds).toBeGreaterThan(one.rounds);
});
test("known work comes from the record, and never from a second reading of the goal", () => {
  expect(dayWork(societyFixture("Draw the harbour and hem the curtain.").life)).toEqual(["drawing", "sewing"]);
  expect(dayWork(societyFixture("Have breakfast.").life)).toEqual([]);
});
test("a post gives something to do, in turn and never one thing four times in an hour", () => {
  const p = post(key => (key.length * 37 % 100) / 100), did: [string, number][] = [];
  for (let now = 0; now < 4 * 3600; now += p.stands(now)) for (const a of p.acts(now, false).slice(0, 1)) { did.push([a.action, now]); p.did(a.action, now); }
  expect(new Set(did.map(d => d[0])).size).toBe(5);
  expect(did.some(d => d[0] === "check the phone")).toBe(false);
  for (const [a, t] of did) expect(did.filter(([b, s]) => b === a && s >= t && s < t + 3600).length).toBeLessThan(4);
});
test("somebody says my of the own things, and speaks only of own work that is no secret and about nobody else", () => {
  expect(inOwnVoice("soak his swollen feet")).toBe("soak my swollen feet");
  expect(inOwnVoice("teach herself to whistle")).toBe("teach myself to whistle");
  expect(inOwnVoice("help Ines with her homework")).toBe("help Ines with her homework");
  const mind = (goal: string, aim: Omit<SavedAim, "quote">) => {
    const { life, profile } = societyFixture(goal, undefined, true, { aims: [{ quote: goal.slice(0, -1), ...aim }] });
    return lifeMind("Alex", { life, profile, household: new Set(), level: 2, home: "flat" }, () => .5);
  };
  expect(mind("Mend his coat.", { kind: "do", act: "mend his coat" }).tells("mend his coat")).toBe("mend my coat");
  expect(mind("Mend his coat.", { kind: "do", act: "mend his coat", secret: true }).tells("mend his coat")).toBeUndefined();
  expect(mind("Cheer up Sam.", { kind: "with", act: "cheer up Sam", person: { quote: "Sam", id: "Sam" } }).tells("cheer up Sam")).toBeUndefined();
});

test("a worker remembers each due job and the rest between jobs at a cut",()=>{
  const draw=(s:string)=>s.length%13/20;
  const before=post(draw), after=post(draw);
  before.acts(22000,true);
  const action=before.acts(33000,true)[0]!;
  before.did(action.action,33000);
  expect(before.stands(33010)).toBeLessThan(900);
  expect(after.stands(33010)).toBe(900);
  after.clock.load(before.clock.save());
  expect(after.stands(33010)).toBe(before.stands(33010));
  expect(after.acts(33361,true)).toEqual(before.acts(33361,true));
});
