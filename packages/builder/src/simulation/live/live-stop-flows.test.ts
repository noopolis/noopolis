import { describe, expect, it } from "vitest";
import { stopFlowTracker } from "./live-stop-flows.ts";
import type { SimEvent } from "./live-types.ts";

const ride = (kind: string, agent: string, stop: string): SimEvent => ({ kind, payload: { agent, service: "line-a", body: "line-a/1", stop } as SimEvent["payload"] });

describe("stopFlowTracker", () => {
  it("counts riders off and on while the vehicle stands at that stop, then forgets them", () => {
    const track = stopFlowTracker();
    const at = { id: "line-a/1", service: "line-a", stop: "centraal" };
    const [first] = track([at], [ride("service.alighted", "a", "centraal"), ride("service.alighted", "b", "centraal"), ride("service.boarded", "c", "centraal")], 122);
    expect(first).toMatchObject({ alighting: 2, boarding: 1, dwellSince: 122 });
    expect(track([at], [], 123)[0]).toMatchObject({ alighting: 2, boarding: 1, dwellSince: 122 });
    expect(track([{ ...at, stop: undefined }], [], 124)[0]).not.toHaveProperty("alighting");
    expect(track([at], [], 130)[0]).not.toHaveProperty("alighting");
  });
});
