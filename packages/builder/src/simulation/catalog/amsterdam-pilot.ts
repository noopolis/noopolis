// The local-runs pilot: one Grok agent on Daimon, and a crowd of 200 around the Dam.
import { applyBlueprint, teamFields } from "@noopolis/model";
import type { Person, Society } from "@noopolis/model";
import { cityTransitLineSpecs } from "../../worlds/contract/index.ts";
import { amsterdamPlace } from "./amsterdam-places.ts";

const polityId = "gemeente-amsterdam";

/** A small Dam scene: four canal houses, the Stadhuis, and one agent who can be asked to go there. */
export function amsterdamPilotSociety(): Society {
  const district = teamFields("centrum", "Centrum and Dam", null, "blue");
  const home = {
    ...teamFields("home-damrak", "House on the Damrak", "centrum", "gold"),
    groupType: "Household",
    mapSymbol: "house",
    cityDistrict: "centrum",
    description: "A household a short walk from Dam Square. The crowd of 200 is anchored here.",
    dynamics: "The household shares the day's plans.",
    networks: [{
      id: "dam-wire", name: "Dam wire", provider: "moltnet",
      server: {
        mode: "managed", listen: { bind: "127.0.0.1", port: 18790 },
        auth: { mode: "none" }, store: { kind: "memory" },
        human_ingress: false, direct_messages: false,
      },
      rooms: [{ id: "dam", members: ["dam-guide"], visibility: "public", write_policy: "registered_agents" }],
    }],
  };
  const stadhuisPlace = amsterdamPlace("stadhuis");
  const agent: Person = {
    id: "dam-guide",
    name: "Dam guide",
    role: "Local guide",
    story: "Lives in the first house on the Damrak and spends the day at the Stadhuis.",
    goal: "Be at Dam Square when asked, and say what you see there.",
    instructions: "Use world tools to move. Do not invent a path the crowd cannot take.",
    teamIds: ["home-damrak"],
    tools: [],
    // A composed run needs one Moltnet room, so its evidence export has a network to read.
    surfaces: { moltnet: [{ network: "dam-wire", rooms: { dam: { wake: "mentions" } } }] },
    runtime: { name: "daimon", options: { engine: "grok" } },
    execution: {
      model: {
        primary: { provider: "xai", name: "grok-4.6", auth: { method: "grok" }, reasoning_effort: "low" },
      },
    },
  };
  const society: Society = {
    id: "amsterdam-pilot",
    name: "Amsterdam pilot",
    projectType: "society",
    description: "One Grok agent on Daimon, and 200 people around Dam Square.",
    liveSession: { speed: 60, simSecondsPerTick: 15, publicTransport: { lines: cityTransitLineSpecs("amsterdam") } },
    liveWeather: { mode: "climate", preset: "amsterdam" },
    teams: [{ ...district, groupType: "Circle", description: "The blocks around Dam Square.", dynamics: "Neighbors share the square." }, home],
    people: [agent],
    relations: [],
    outdoorPlaces: [{ id: stadhuisPlace.id, name: stadhuisPlace.name, kind: "park", district: stadhuisPlace.district,
      affordances: structuredClone(stadhuisPlace.affordances) }],
    polities: [{ id: polityId, name: "Gemeente Amsterdam" }],
    districts: [{ id: "centrum", name: "Centrum and Dam", polityId }],
    population: "population/amsterdam-dam",
    prompt: "# Amsterdam pilot\n\nOne agent and a crowd of 200 around Dam Square.\n",
  };
  applyBlueprint(society, society, "amsterdam");
  society.population = "population/amsterdam-dam";
  return society;
}
