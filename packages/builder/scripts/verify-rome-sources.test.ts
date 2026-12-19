import { describe, expect, it } from "vitest";
import { checkPlanHonesty, verifyRomeSources } from "./verify-rome-sources.ts";

describe("rome sources verification", () => {
  it("validates every rome source dataset with zero schema, licence, honesty, exclusion, or formatting errors", () => {
    const { errors, summary } = verifyRomeSources();
    expect(errors).toEqual([]);
    expect(Object.keys(summary).length).toBe(23);
  });

  it("rejects any typological or guessed plan that claims the excavated label", () => {
    expect(checkPlanHonesty("plans-test[0]", {
      plan_basis: "typological",
      plan_source: "Pompeii Tannery I.5.2 comparative typology",
      status: "excavated",
    })).not.toEqual([]);

    expect(checkPlanHonesty("plans-test[1]", {
      plan_basis: "excavated",
      plan_source: "Pompeii Tannery I.5.2 comparative typology",
      status: "excavated",
    })).not.toEqual([]);

    expect(checkPlanHonesty("plans-test[2]", {
      plan_basis: "reconstructed from a published plan",
      status: "guessed",
    })).not.toEqual([]);

    expect(checkPlanHonesty("plans-test[3]", {
      plan_basis: "typological",
      plan_source: "Pompeii Tannery I.5.2 comparative typology",
      status: "reconstructed",
    })).toEqual([]);
  });
});
