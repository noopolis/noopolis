import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { applyGroupFormations, type GroupWalkerPose } from "./street-group-formation.ts";

describe("street group formations", () => {
  it("places couples side by side perpendicular to their heading", () => {
    const walkers: GroupWalkerPose[] = [
      { id: "alice", at: [10, 0.3, 20], heading: 0, moving: true, group: "couple-1" },
      { id: "bob", at: [10, 0.3, 20], heading: 0, moving: true, group: "couple-1" },
    ];
    const formed = applyGroupFormations(walkers, 1);
    assert.equal(formed[0]?.groupSize, 2);
    assert.equal(formed[1]?.groupSize, 2);
    // Heading 0 (+X): side-by-side separates along Z while keeping X nearly equal.
    assert.ok(Math.abs((formed[0]!.at![2]!) - (formed[1]!.at![2]!)) > 0.5, "couple walks side by side");
    assert.ok(Math.abs((formed[0]!.at![0]!) - (formed[1]!.at![0]!)) < 0.2, "couple stays abreast");
  });

  it("clusters a tour group behind its guide and flags the leader", () => {
    const walkers: GroupWalkerPose[] = Array.from({ length: 12 }, (_, i) => ({
      id: `canal-tour.${i}`,
      at: [50, 0.3, 10],
      heading: 0,
      moving: true,
      group: "canal-tour#0",
      ...(i === 0 ? { guide: true } : {}),
    }));
    const formed = applyGroupFormations(walkers, 1);
    const guide = formed[0]!;
    assert.equal(guide.guide, true);
    assert.equal(guide.groupSize, 12);
    for (let i = 1; i < formed.length; i++) {
      assert.ok((formed[i]!.at![0]!) < (guide.at![0]!), `follower ${i} walks behind guide`);
    }
  });

  it("leaves a split member beyond cohesion distance at its observed pose", () => {
    const walkers: GroupWalkerPose[] = [
      { id: "parent", at: [100, 0.3, 0], heading: 0, moving: true, group: "fam-1" },
      { id: "kid-a", at: [99.5, 0.3, 0], heading: 0, moving: true, group: "fam-1" },
      { id: "kid-b", at: [10, 0.3, 0], heading: 0, moving: true, group: "fam-1" },
    ];
    const formed = applyGroupFormations(walkers, 1);
    assert.equal(formed[0]?.groupSize, 2);
    assert.equal(formed[1]?.groupSize, 2);
    assert.deepEqual(formed[2]?.at, [10, 0.3, 0], "distant split member is not pulled to leader");
    assert.equal(formed[2]?.groupSize, undefined);
  });
});
