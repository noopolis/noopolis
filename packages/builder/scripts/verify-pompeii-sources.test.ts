import { describe, expect, it } from "vitest";
import { verifyPompeiiSources } from "./verify-pompeii-sources.ts";

describe("pompeii sources verification", () => {
  it("validates every pompeii source dataset with zero schema, licence, exclusion, or formatting errors", () => {
    const { errors, summary } = verifyPompeiiSources();
    expect(errors).toEqual([]);
    expect(Object.keys(summary).length).toBe(16);
  });
});
