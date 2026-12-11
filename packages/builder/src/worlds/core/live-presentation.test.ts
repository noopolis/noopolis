import { strict as assert } from "node:assert";
import { test } from "vitest";
import { presentationOf, presentations } from "./live-presentation.ts";

test("a profile's pronouns say whether its body presents as a woman or a man", () => {
  assert.equal(presentationOf({ story: "A teacher. She plans the day hour by hour.", goal: "Get Julián to say what is wrong." }), "woman");
  assert.equal(presentationOf({ story: "Every gig he booked was cancelled. He fills the day with repairs." }), "man");
  assert.equal(presentationOf({ story: "Runs the bakery on the corner." }), undefined);
  assert.equal(presentationOf({ story: "She met him at a fair; he was funny, she was not." }), undefined);
  assert.equal(presentationOf({ story: "Shepherd and theme park owner." }), undefined);
  assert.deepEqual([...presentations([{ id: "a", story: "She sings." }, { id: "b", story: "Sings." }])], [["a", "woman"]]);
});
