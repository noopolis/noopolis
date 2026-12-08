// The local-runs pilot: one Grok agent on Daimon, and a crowd of 200 around the Dam.
import { applyBlueprint, teamFields } from "@noopolis/model";
import type { Person, Society, Team } from "@noopolis/model";
import { cityTransitLineSpecs } from "../../worlds/contract/index.ts";
import { amsterdamPlace, type AmsterdamPlace } from "./amsterdam-places.ts";

const polityId = "gemeente-amsterdam";

function placeTeam(place: AmsterdamPlace): Team {
  return {
    ...teamFields(place.id, place.name, place.district, "coral"),
    groupType: "Organization",
    description: place.description,
    dynamics: "Colleagues share what they saw and coordinate the day's work.",
    mapSymbol: "office",
    buildingUse: place.use,
    cityDistrict: place.district,
    affordances: structuredClone(place.affordances),
  };
}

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
  };
  const stadhuis = amsterdamPlace("stadhuis");
  const agent: Person = {
    id: "dam-guide",
    name: "Dam guide",
    role: "Local guide",
    story: "Lives in the first house on the Damrak and spends the day at the Stadhuis.",
    goal: "Be at Dam Square when asked, and say what you see there.",
    instructions: "Use world tools to move. Do not invent a path the crowd cannot take.",
    teamIds: ["home-damrak", "stadhuis"],
    tools: [],
    runtime: { name: "daimon" },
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
    teams: [{ ...district, groupType: "Circle", description: "The blocks around Dam Square.", dynamics: "Neighbors share the square." }, home, placeTeam(stadhuis)],
    people: [agent],
    relations: [],
    outdoorPlaces: [],
    polities: [{ id: polityId, name: "Gemeente Amsterdam" }],
    districts: [{ id: "centrum", name: "Centrum and Dam", polityId }],
    population: "population/amsterdam-dam",
    prompt: "# Amsterdam pilot\n\nOne agent and a crowd of 200 around Dam Square.\n",
  };
  applyBlueprint(society, society, "amsterdam");
  society.population = "population/amsterdam-dam";
  return society;
}
