import { expect, test } from "vitest";
import { advanceNeeds, personalChoice, type Option, type PersonalFacts } from "./personal-choice.ts";
const wait: Option = { verb: "wait", params: {}, goal: "pause", drive: "comfort", finish: false };
const eat: Option = { verb: "use", params: { thing: "table", action: "eat" }, goal: "breakfast", drive: "hunger", finish: true };
const hand: Option = { verb: "hand", params: { item: "book", to: "@alex" }, drive: "company", goal: "share", finish: true };
const input: PersonalFacts = {
  actor: "one", role: "editor", room: "kitchen", now: 50, busy: false, waitingForReply: false, departing: false,
  needs: { hunger: .7, company: .25, tiredness: .1, duty: .2, curiosity: .6, comfort: .3 },
  persona: { sociability: .4, diligence: .6, openness: .2, habit: "wash", tastes: {} },
  inEarshot: [{ id: "alex", familiar: true, warmth: .6, greeted: false }], recent: [], legal: [wait, eat, hand],
};
const pick = (facts: Partial<PersonalFacts>) => personalChoice({ ...input, ...facts }, 12, { mode: "plain" }).chosen.option;
test("personal rank explains the choice and repeats without changing evidence", () => {
  const prior = structuredClone(input);
  const a = personalChoice(input, 789, { mode: "plain", temperature: .18 });
  expect(a).toEqual(personalChoice(input, 789, { mode: "plain", temperature: .18 }));
  expect(input).toEqual(prior);
  expect(a.chosen.option).toEqual(eat);
  for (const r of a.ranked) {
    expect(r.reasons.reduce((s, v) => s + v.share, 0)).toBeCloseTo(1);
    expect(r.reasons.reduce((s, v) => s + v.points, 0)).toBeCloseTo(r.score);
  }
  expect(pick({ busy: true })).toBe(wait);
  expect(pick({ legal: [wait, hand] })).toBe(wait);
  expect(pick({ legal: [wait, { ...hand, basis: "request" }] }).verb).toBe("hand");
});
test("an urgent question can interrupt a task, a completed greeting cannot loop", () => {
  const speak: Option = { ...hand, verb: "say", params: { to: "@alex" }, speech: { act: "answer", listener: "alex", source: "q", topic: "time" } };
  const facts = { legal: [wait, eat, speak], busy: true };
  expect(pick(facts)).toBe(wait);
  expect(pick({ ...facts, cue: { source: "q", speaker: "alex", topic: "time" } })).toBe(speak);
  expect(pick({ ...facts, inEarshot: [] })).toBe(wait);
  const greeting: Option = { ...speak, speech: { act: "greet", listener: "alex", topic: "hello" } };
  expect(pick({ legal: [greeting, wait], inEarshot: [{ id: "alex", warmth: 1, familiar: true, greeted: true }] })).toBe(wait);
});
test("needs recover by elapsed time and a stale intention expires", () => {
  const { needs } = input;
  expect(advanceNeeds(needs, 60).hunger).toBeGreaterThan(needs.hunger);
  expect(advanceNeeds(needs, 60, "hunger").hunger).toBeLessThan(needs.hunger);
  expect(advanceNeeds(advanceNeeds(needs, 10), 50).company).toBeCloseTo(advanceNeeds(needs, 60).company);
  const facts = { needs: { ...needs, hunger: 0 }, intention: { goal: "breakfast", since: 20, until: 60, source: "plan" } };
  expect(pick(facts)).toBe(eat);
  expect(pick({ ...facts, now: 61 })).toBe(wait);
});
test("an available meal can wait when I am full, or have to leave now", () => {
  const plate: Option = {...eat,goal:"eat",motive:"prepared plate of vegetables",requiresSec:600};
  const go: Option = {verb:"go",params:{to:"work"},goal:"visit/work",drive:"duty",finish:true};
  const kitchen: Partial<PersonalFacts> = {legal:[wait,plate],nearby:{jobs:[],aisles:[],seats:[],guests:[],servings:[{kind:"meal",item:"plate of vegetables",portions:1}]}};
  expect(pick(kitchen)).toBe(plate);
  expect(pick({...kitchen,needs:{...input.needs,hunger:.01}})).toBe(wait);
  expect(pick({...kitchen,legal:[wait,plate,go],due:{goal:go.goal,seconds:0},departing:true})).toBe(go);
});
test("someone else's hunger can tip my next choice but cannot give me an appetite",()=>{
  const work:Option={...eat,goal:"work",drive:"duty",motive:"write a report"};
  const food={...eat,goal:"eat"};
  const sharedMeal={source:"words",speaker:"alex",at:48};
  const fixed={legal:[wait,work,food]};
  expect(pick(fixed)).toBe(work);
  expect(pick({...fixed,sharedMeal})).toBe(food);
  expect(pick({...fixed,sharedMeal,needs:{...input.needs,hunger:.1}})).toBe(work);
});
