import { describe, expect, it } from "vitest";
import { emptySociety, itemPresets, setPlaceNetwork, societyNetworks, teamFields, type Person, type Society, type Team } from "@noopolis/model";
import type { Whereabouts } from "./society-bodies.ts";
import { networkRoom, networkTurn } from "./society-networks.ts";
import type { MoltnetMessage } from "./society-payload.ts";

const phone = itemPresets.phone?.();
const person = (id: string, teamIds: string[], carries = false): Person =>
  ({ id, name: id[0]?.toUpperCase() + id.slice(1), role: "", story: "", goal: "", instructions: "", tools: [], teamIds, ...(carries && phone && { items: [{ id: id + "-phone", ...phone }] }) });

/** A home of two (Ada, Bo), an office with its clerk (Cy) and a café with a computer; Di carries a phone. */
function town(): Society {
  const s = emptySociety("Town");
  const root = teamFields("town", "Town");
  const home: Team = { ...teamFields("home", "Quinn home", "town"), groupType: "Household" };
  const office: Team = { ...teamFields("office", "Station", "town"), groupType: "Organization" };
  const cafe: Team = { ...teamFields("cafe", "Corner café", "town"), groupType: "Organization" };
  s.rootGroupId = "town";
  s.teams = [root, home, office, cafe];
  s.people = [person("ada", ["home"]), person("bo", ["home"]), person("cy", ["office"]), person("di", ["town"], true)];
  setPlaceNetwork(s, home, "household", true);
  setPlaceNetwork(s, office, "intranet", true);
  setPlaceNetwork(s, cafe, "internet", true);
  return s;
}

function harness() {
  const s = town();
  const rooms = new Map<string, MoltnetMessage[]>();
  const options = {
    type: { Object: (properties: object) => ({ type: "object", properties }), String: (options?: object) => ({ type: "string", ...options }) },
    transport: {
      roomMessages: async (id: string) => ({ messages: rooms.get(id) ?? [] }),
      send: async (body: object) => {
        const sent = body as { from: { id: string }; target: { room_id: string }; parts: { text: string }[] };
        rooms.set(sent.target.room_id, [...rooms.get(sent.target.room_id) ?? [], { from: { id: sent.from.id }, parts: sent.parts }]);
      },
    },
    networks: societyNetworks(s),
    names: new Map(s.people.map((p) => [p.id, p.name])),
    used: () => {},
  };
  const seen = (id: string, where: Whereabouts) => {
    const agent = s.people.find((p) => p.id === id);
    if (!agent) throw Error("no " + id);
    const turn = networkTurn(options, agent, where);
    return { ...turn, names: turn.tools.map((tool) => tool.name), networks: turn.reach.map((n) => n.id) };
  };
  return { seen, rooms };
}
const at = (place: string): Whereabouts => ({ place, moving: false });
const walking: Whereabouts = { to: "office", moving: true };

describe("place networks in a mind run", () => {
  it("gives an agent at home the household tools and takes them away when it leaves", () => {
    const { seen } = harness();
    expect(seen("ada", at("home"))).toMatchObject({ names: ["network_post", "network_read"], networks: ["household-home"] });
    expect(seen("ada", walking)).toMatchObject({ names: [], networks: [] });
    expect(seen("ada", at("cafe"))).toMatchObject({ names: ["network_post", "network_read"], networks: ["internet"] });
    expect(seen("ada", at("office")).names).toEqual([]);
  });

  it("gives a member at the office the intranet, and nobody else", () => {
    const { seen } = harness();
    expect(seen("cy", at("office")).networks).toEqual(["intranet-office"]);
    expect(seen("cy", at("home")).networks).toEqual([]);
    expect(seen("ada", at("office")).networks).toEqual([]);
  });

  it("gives an agent with a phone the internet anywhere, even on the way", () => {
    const { seen } = harness();
    for (const where of [at("home"), at("office"), walking]) expect(seen("di", where).networks).toEqual(["internet"]);
    expect(seen("bo", walking).networks).toEqual([]);
  });

  it("lets a housemate read what was posted at home, and refuses a network out of reach", async () => {
    const { seen, rooms } = harness();
    const call = async (turn: ReturnType<typeof seen>, name: string, params: object): Promise<string> => {
      const tool = turn.tools.find((t) => t.name === name);
      if (!tool) throw Error("no " + name);
      return (await tool.execute("call", params)).content.map((part) => part.text ?? "").join("");
    };
    await call(seen("ada", at("home")), "network_post", { network: "household-home", text: "Out of milk." });
    expect(rooms.get(networkRoom("household-home"))).toHaveLength(1);
    expect(await call(seen("bo", at("home")), "network_read", { network: "household-home" })).toBe("Ada: Out of milk.");
    await expect(call(seen("di", walking), "network_read", { network: "household-home" })).rejects.toThrow(/cannot reach/);
  });
});
