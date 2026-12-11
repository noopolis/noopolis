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
