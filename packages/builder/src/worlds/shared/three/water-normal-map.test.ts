import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { buildWaterNormalPixels, prepareWaterNormalPixels } from "./water-normal-map.ts";

test("prepares the existing ripple pixels and reuses them on first draw", async () => {
  const pixels = await prepareWaterNormalPixels();
  expect(pixels).toBe(buildWaterNormalPixels());
  expect(createHash("sha256").update(pixels!).digest("hex")).toBe("2b81f64a0b3069eb4f7246dca147b56a7e1fd5847a4cd3b5620928ce42eed330");
  expect(prepareWaterNormalPixels()).toBeUndefined();
});
