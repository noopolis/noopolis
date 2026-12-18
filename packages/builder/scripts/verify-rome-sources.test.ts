import { describe, expect, it } from "vitest";
import { verifyRomeSources } from "./verify-rome-sources.ts";

describe("rome sources verification", () => {
  it("validates every rome source dataset with zero schema, licence, exclusion, or formatting errors", () => {
    const { errors, summary } = verifyRomeSources();
    expect(errors).toEqual([]);
    expect(Object.keys(summary).length).toBe(23);
  });
});
