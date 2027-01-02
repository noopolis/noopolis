import { expect, test, vi } from "vitest";
import { personalExp } from "./personal-decay.ts";
import { rulesOf } from "./society-rules.ts";
import { advanceNeeds } from "./personal-choice.ts";
import { createInteroceptionSystem } from "./society-interoception.ts";

test("decay agrees with the exponential over the activity and choice range", () => {
  let worst = 0;
  for (let i = -8000; i <= 400; i++) {
    const x = i / 100, old = Math.exp(x);
    worst = Math.max(worst, Math.abs(personalExp(x, true) / old - 1));
    expect(personalExp(x, false)).toBe(old);
  }
  expect(worst).toBeLessThan(2e-13);
  expect(personalExp(-Infinity, true)).toBe(0);
  expect(personalExp(0, true)).toBe(1);
});

test("only rule 42 and its successors bypass the engine exponential", () => {
  expect(rulesOf(24).exact).toBe(false);
  expect(rulesOf(42).exact).toBe(true);
  const old = vi.spyOn(Math, "exp").mockImplementation(() => { throw Error("engine exponential"); });
  try {
    const need = {hunger:.5, tiredness:.5, comfort:.5, curiosity:.5, duty:.5, company:.5};
    const next = advanceNeeds(need, 10, "hunger", undefined, true);
    expect(next.hunger).toBeLessThan(.5);
    expect(next.comfort).toBeGreaterThan(.5);
    const system = createInteroceptionSystem({agents:[{id:"a"}], seed:"clock"});
    for (const t of [0,1]) system.step(t, () => ({moving:false}), () => false, false, true);
    expect(() => advanceNeeds(need, 10, "hunger", undefined, false)).toThrow("engine exponential");
  } finally { old.mockRestore(); }
});
