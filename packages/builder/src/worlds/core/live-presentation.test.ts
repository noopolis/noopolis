import { strict as assert } from "node:assert";
import { test } from "vitest";
import { presentationOf, profileLookOf, profileLooks } from "./live-presentation.ts";

test("a profile's pronouns say whether its body presents as a woman or a man", () => {
  assert.equal(presentationOf({ story: "A teacher. She plans the day hour by hour.", goal: "Get Julián to say what is wrong." }), "woman");
  assert.equal(presentationOf({ story: "Every gig he booked was cancelled. He fills the day with repairs." }), "man");
  assert.equal(presentationOf({ story: "Runs the bakery on the corner." }), undefined);
  assert.equal(presentationOf({ story: "She met him at a fair; he was funny, she was not." }), undefined);
  assert.equal(presentationOf({ story: "Shepherd and theme park owner." }), undefined);
  assert.deepEqual([...profileLooks([{ id: "a", story: "She sings." }, { id: "b", story: "Sings." }])].map(([id, look]) => [id, look.presents]), [["a", "woman"]]);
});

test("a profile's age and appearance reach its look, and one key tells looks apart", () => {
  const look = profileLookOf({ story: "He fixes mixers.", age: 36, appearance: { description: "Short dark hair, a short beard", skin: "fair" } });
  assert.deepEqual(look?.picks, { hair: "short", hairColor: "dark brown", facialHair: "beard", skin: "fair" });
  assert.equal(look?.years, 36);
  assert.equal(look?.presents, "man");
  assert.notEqual(look?.key, profileLookOf({ story: "He fixes mixers.", age: 36 })?.key);
  assert.equal(profileLookOf({ story: "Fixes mixers." }), undefined);
});
