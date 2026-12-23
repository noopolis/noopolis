import { expect, test } from "vitest";
import { personOf } from "../../../shared/three/index.ts";
import { bodyOf } from "../layout/pompeii-venue-crowd.ts";

test("a venue knows whether the figure drawn for an id is a woman or a man", () => {
  for (let i = 0; i < 400; i++) expect(bodyOf(`crowd.${i}~${i % 7}`)).toBe(personOf(`crowd.${i}~${i % 7}`, false).presents);
});
