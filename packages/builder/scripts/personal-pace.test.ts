import { expect, test } from "vitest";
import { wantsHotDrink } from "./personal-interests.ts";
import { morning } from "./personal-pace.ts";
import type { Option } from "./personal-choice.ts";
const p = { sociability:.5, diligence:.6, openness:.7, habit:"tea", tastes:{} };
const drawing: Option = { verb:"use", params:{ thing:"pencils", action:"draw" }, goal:"drawing", drive:"duty", finish:true };

test("a session is personal and reproducible, with a balance at the start of the scene", () => {
  const values = Array.from({length:16}, (_,i) => morning("s",String(i),p).length(drawing,180,true)!);
  expect(new Set(values.map(t => t.durationSec)).size).toBeGreaterThan(4);
  expect(values.some(t => t.elapsedSec > 0)).toBe(true);
  for (const [i,t] of values.entries()) {
    const m = morning("s",String(i),p);
    expect(m.length(drawing,180,true)).toEqual(t);
    expect(m.length(drawing,180,false)?.durationSec).toBe(t.durationSec+t.elapsedSec);
    expect(t.durationSec).toBeGreaterThan(0);
    expect(m.length({...drawing,params:{thing:"table",action:"eat"}},600,true)).toBeUndefined();
  }
});
test("an interrupted project loses interest for time actually spent only", () => {
  const m = morning("s","x",p), before=m.taste("drawing");
  m.remember({...drawing,session:m.length(drawing,180,false)!},5);
  m.update(15,true);
  expect(m.taste("drawing")).toBe(before);
  m.update(65,false);
  expect(m.taste("drawing")).toBeCloseTo(before-.5);
  m.update(125,false);
  expect(m.taste("drawing")).toBeCloseTo(before-.5);
});

test("liking a drink cannot create thirst", () => {
  expect(wantsHotDrink(.1,0,1)).toBe(false);
  expect(wantsHotDrink(.1,.45,0)).toBe(true);
  expect(wantsHotDrink(.32,.1,.9)).toBe(true);
  expect(wantsHotDrink(.32,.1,.1)).toBe(false);
});
