import { expect, test } from "vitest";
import { attention, replyDelay } from "./personal-attention.ts";
import { personalLines, relevantListener } from "./personal-expression.ts";
import { conversationTopic } from "./personal-conversation.ts";
import type { Speech } from "./personal-choice.ts";
const work = { taskId:"t", agent:"a",place:"flat",room:"living room",prop:"desk",action:"use laptop",startedSec:0,durationSec:300 };
const draw = () => .5;
test("a continuing encounter, including an overheard line, needs no new greeting", () => {
  const mind = attention(.5, draw);
  mind.notice(0, ["a"], [], id => id.toUpperCase());
  mind.notice(1, ["a","b"], [], id => id.toUpperCase());
  expect(mind.met("a")).toBe(true);
  expect(mind.met("b")).toBe(false);
  mind.notice(3, ["a","b"], [{band:"clear", line:"line", called:false, speaker:"B", who:"B", text:"Hey!", place:"flat", minute:0, read:false}], id => id.toUpperCase());
  expect(mind.met("b")).toBe(true);
  for (let t = 4; t <= 300; t++) mind.notice(t, ["a"], [], id => id.toUpperCase());
  expect(mind.met("a")).toBe(true);
  mind.notice(301, ["b"], [], id => id.toUpperCase());
  expect(mind.met("b")).toBe(false);
});
test("attention depends on effort and length but does not stop work", () => {
  const mind = attention(.5, draw);
  expect(replyDelay("Can I borrow some scissors?",work,.5,draw)).toBeGreaterThan(replyDelay("Hi!",undefined,.5,draw));
  expect(mind.thought(1,work)).toBe(false);
  expect(mind.thought(100,work)).toBe(true);
  expect(mind.thought(101,work)).toBe(false);
  expect(work.durationSec).toBe(300);
});
test("a lender is a lead only for a new question, and my recent words affect the line", () => {
  const s: Speech = { act:"ask", listener:"a", topic:"request", fact:"pencils", expression:{ item:"pencils", reason:"draw", manner:"young", relation:"parent" } };
  const people = [{id:"b", evidence:"gave" as const}];
  expect(relevantListener(s,people)).toBe("b");
  expect(relevantListener({...s,source:"line"},people)).toBe("a");
  const lines = personalLines(s,[]);
  expect(lines.map(conversationTopic)).toEqual(["request","request"]);
  expect(personalLines({...s,expression:{...s.expression,recent:[lines[0]!]}},[])).toEqual(lines.slice(1));
});
test("an explicit parent title reaches a short request without guessing a name", () => {
  const request: Speech = { act:"ask", listener:"a", topic:"request", fact:"pencils",
    expression:{ item:"pencils", reason:"draw", manner:"young", relation:"parent", shared:true, title:"Dad" } };
  const lines = personalLines(request,[]);
  expect(lines.every(s => s.startsWith("Dad,"))).toBe(true);
  expect(lines.map(conversationTopic)).toEqual(["request","request"]);
});
test("an excited child and a quieter child make recognizable requests to a parent", () => {
  const request: Speech = { act:"ask", listener:"p", topic:"request", fact:"pencils",
    expression:{ item:"pencils", reason:"draw", manner:"young", relation:"parent", shared:true, title:"Mom" } };
  const quiet = personalLines(request,[]);
  const eager = personalLines({...request, expression:{...request.expression,eager:true}},[]);
  expect(quiet.some(s => eager.includes(s))).toBe(false);
  expect([...quiet,...eager].every(s => s.startsWith("Mom,") && conversationTopic(s) === "request")).toBe(true);
});
