import assert from "node:assert/strict";
import { test } from "vitest";
import { chapterShot } from "./city-tour-shots.ts";
import type { MomentSubject } from "./city-moments.ts";

const subject = (type: MomentSubject["type"]): MomentSubject => ({ id: "x", name: "X", type });

test("each chapter gets the shot that tells it: platforms for stops, close-ups for talk, street and shoulder on the move", () => {
  assert.equal(chapterShot("board", subject("spot")), "platform");
  assert.equal(chapterShot("chat", subject("agent")), "closeup");
  assert.equal(chapterShot("board", subject("vehicle")), "street", "a tram coming in, seen from the street");
  assert.equal(chapterShot("journey", subject("vehicle")), "shoulder", "riding along behind it");
  assert.equal(chapterShot("ride", subject("agent")), "street");
  assert.notEqual(chapterShot("commute", subject("agent"), 0), chapterShot("commute", subject("agent"), 1), "walks alternate");
});

test("a person's day is told in shots that change from step to step, and close-ups wherever they stay", () => {
  assert.equal(chapterShot("home", subject("agent"), 0, "closeup"), "closeup", "at home it is always a close-up");
  assert.equal(chapterShot("work", subject("agent"), 0, "closeup"), "closeup");
  assert.equal(chapterShot("wait", subject("spot")), "platform", "a wait is watched from the platform");
  assert.equal(chapterShot("ride", subject("vehicle")), "shoulder", "a ride is seen behind the tram they are on");
  const walk = chapterShot("walk", subject("agent"));
  assert.notEqual(chapterShot("walk", subject("agent"), 0, walk), walk, "the next step on foot changes shot");
  assert.notEqual(chapterShot("arrive", subject("agent"), 0, "street"), "street");
});
