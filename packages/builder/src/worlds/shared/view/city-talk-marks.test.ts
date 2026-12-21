import assert from "node:assert/strict";
import { test } from "vitest";
import { emptySociety, speakerColor, type Society } from "@noopolis/model";
import { speakerTone } from "./city-talk-marks.ts";

// A café whose whole staff and its regulars share one gold group.
const cafe: Society = { ...emptySociety("Cafe"),
  teams: [{ id: "cafe", name: "Cafe", parentId: null, color: "gold", description: "", mode: "swarm", leadId: null, dynamics: "", groupType: "Team" }],
  people: ["crema", "max", "dev", "gus"].map((id) => ({ id, name: id, role: "", tools: [], teamIds: ["cafe"], story: "", goal: "", instructions: "" })) };

test("speakers of one group light up in colours of their own, the tokens their chat lines carry", () => {
  const tones = cafe.people.map((p) => speakerTone(cafe, p.id));
  assert.equal(new Set(tones).size, cafe.people.length, tones.join(" "));
  for (const p of cafe.people) assert.equal(speakerTone(cafe, p.id), "var(--" + speakerColor(cafe, p.id) + ")");
});
