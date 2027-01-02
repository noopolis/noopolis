import { expect, it } from "vitest";
import { compactTools } from "./society-models.ts";

it("preserves the distinction between a read source and a person in compact schemas", () => {
  const tool = (name: string) => ({ type: "function" as const, function: { name, description: "source", parameters: {
    type: "object", properties: { from: { type: "string" } },
  } } });
  const [read, take] = compactTools([tool("read"), tool("take")]);
  for (const word of ["here", "signs", "phone", "network"]) expect(JSON.stringify(read)).toContain(word);
  expect(JSON.stringify(take)).not.toContain("recent speech");
});
