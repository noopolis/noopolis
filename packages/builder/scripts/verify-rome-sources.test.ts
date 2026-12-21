import { describe, expect, it } from "vitest";
import { checkBakedStatuses, checkPlaceStatuses } from "./verify-rome-baked-status.ts";
import { checkPlanHonesty, verifyRomeSources } from "./verify-rome-sources.ts";

describe("rome sources verification", () => {
  it("validates every rome source dataset with zero schema, licence, honesty, exclusion, or formatting errors", () => {
    const { errors, summary } = verifyRomeSources();
    expect(errors).toEqual([]);
    expect(Object.keys(summary).length).toBe(33);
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

  it("rejects a baked or place label stronger than its plan, and passes an honest one", () => {
    const typological = { id: "plan-x", plan_basis: "typological", baked_names: ["Castra"] };
    const published = { id: "plan-y", plan_basis: "reconstructed from a published plan", baked_names: ["Baths"] };
    expect(checkBakedStatuses([typological], new Map([["Castra", "excavated"]]))).toHaveLength(1);
    expect(checkBakedStatuses([typological], new Map([["Castra", "attested_fur"]]))).toHaveLength(1);
    expect(checkBakedStatuses([published], new Map([["Baths", "excavated"]]))).toHaveLength(1);
    expect(checkBakedStatuses([typological], new Map([["Castra", "reconstructed"]]))).toEqual([]);
    expect(checkBakedStatuses([published], new Map([["Baths", "attested_fur"]]))).toEqual([]);
    expect(checkBakedStatuses([typological], new Map())).toHaveLength(1);
    expect(checkPlaceStatuses([{ id: "x", status: "excavated" }], [typological])).toHaveLength(1);
    expect(checkPlaceStatuses([{ id: "x", status: "reconstructed" }], [typological])).toEqual([]);
  });
});
