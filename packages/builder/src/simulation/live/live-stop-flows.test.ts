import { describe, expect, it } from "vitest";
import { stopFlowTracker } from "./live-stop-flows.ts";
import type { SimEvent } from "./live-types.ts";

const ride = (kind: string, agent: string, stop: string): SimEvent => ({ kind, actor: agent, payload: { agent, service: "line-a", body: "line-a/1", stop } as SimEvent["payload"] });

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

  it("keeps the identity of riders at a stop and leaves earlier frames intact", () => {
    const track = stopFlowTracker(true);
    const bus = { id: "line-a/1", stop: "centraal" };
    const [first] = track([bus], [ride("service.alighted", "rider.1", "centraal")], 26);
    const [next] = track([bus], [ride("service.boarded", "rider.2", "centraal")], 27);
    expect(first?.platformRiders).toEqual({ alighting: ["rider.1"], boarding: [] });
    expect(next?.platformRiders).toEqual({ alighting: ["rider.1"], boarding: ["rider.2"] });
    expect(track([{ ...bus, stop: "next" }], [], 28)[0]?.platformRiders).toBeUndefined();
  });
});
