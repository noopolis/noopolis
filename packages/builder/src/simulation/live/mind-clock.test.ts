import { describe, expect, it } from "vitest";
import { createMindClock, type MindAction, type MindOrganization } from "./mind-clock.ts";

// One mind asked at decision tick 0; a scripted bell rings on every decision tick.
function society() {
  const resolved: { id: string; atTick: number }[] = [];
  const organization: MindOrganization = {
    step: (tick) => ({
      actions: [{ bell: tick }],
      messages: [],
      wakes: tick === 0 ? [{ decision_id: "mara-speak", agent: "mara", tick, reason: "due" }] : [],
    }),
    resolve: (id, actions: readonly MindAction[], atTick) => {
      resolved.push({ id, atTick });
      return { actions: [...actions], messages: [], wakes: [] };
    },
  };
  const frames: unknown[][] = [];
  return { organization, world: { step: (actions: unknown[]) => frames.push(actions) }, frames, resolved };
}

const say: MindAction = { type: "say", network: "local", room: "floor", text: "hi" };

describe("mind clock", () => {
  it("keeps the sim clock running while a mind thinks and applies the answer on the tick it lands", () => {
    const { organization, world, frames, resolved } = society();
    const clock = createMindClock(organization, world);
    expect(clock.step()).toMatchObject({ holding: false, tick: 0, open: [{ decision_id: "mara-speak" }] });
    expect(clock.step()).toMatchObject({ holding: false, tick: 1 });
    expect(clock.step()).toMatchObject({ holding: false, tick: 2 });
    expect(clock.settle("mara-speak", [say]).holding).toBe(false);
    expect(clock.step()).toMatchObject({ tick: 3, decisions: [{ agent: "mara", asked: 0, applied: 3 }] });
    expect(resolved).toEqual([{ id: "mara-speak", atTick: 0 }]);
    expect(frames).toEqual([[{ bell: 0 }], [], [], [say, { bell: 1 }]]);
    expect(clock.step().actions).toEqual([{ bell: 2 }]);
    expect(clock.decisions()).toEqual([{ decision_id: "mara-speak", agent: "mara", asked: 0, applied: 3 }]);
  });

  it("holds the sim clock only when the run waits for minds", () => {
    const { organization, world, frames } = society();
    const clock = createMindClock(organization, world, { wait: true });
    expect(clock.step()).toMatchObject({ holding: true, tick: 0 });
    expect(clock.step()).toMatchObject({ holding: true, tick: 0 });
    expect(frames).toEqual([]);
    expect(clock.settle("mara-speak", [say])).toMatchObject({ holding: false, tick: 0, decisions: [{ asked: 0, applied: 0 }] });
    expect(frames).toEqual([[{ bell: 0 }, say]]);
    expect(clock.tick).toBe(1);
  });

  it("refuses an answer for a mind that is not open", () => {
    const { organization, world } = society();
    expect(() => createMindClock(organization, world).settle("kit-act", [])).toThrow("No mind is open for kit-act.");
  });
});
