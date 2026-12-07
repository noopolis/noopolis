// Compact multi-province regional society fixture (Latium/Rome/Ostia + Campania/Pompeii) used by legacy
// regional `romanEmpireScene` and Roman interior unit tests without pinning `society/roman-empire` to it.
import type { Person, Society, Team } from "@noopolis/model";

const circle = (id: string, name: string, parentId: string | null, city = false): Team => ({
  id, name, parentId, color: city ? "coral" : "gold", description: "", mode: "swarm", leadId: null, dynamics: "",
  groupType: "Circle", mapSymbol: "district", ...(city && { sceneRenderer: "roman-empire", worldLayout: "metropolis" }),
});
const home = (id: string, name: string, parentId: string): Team => ({
  id, name, parentId, color: "gold", description: "", mode: "swarm", leadId: null, dynamics: "",
  groupType: "Household", mapSymbol: "house",
});
const site = (id: string, name: string, parentId: string, buildingUse: string): Team => ({
  id, name, parentId, color: "gold", description: "", mode: "swarm", leadId: null, dynamics: "",
  groupType: "Organization", mapSymbol: "office", buildingUse,
});
const agent = (id: string, name: string, role: string, teamIds: string[]): Person => ({
  id, name, role, teamIds, tools: [], story: "", goal: "", instructions: "",
});

export function romanRegionalFixture(): Society {
  return {
    id: "roman-empire", name: "Roman Empire", projectType: "society",
    sceneRenderer: "roman-empire", worldLayout: "roman-empire", blueprint: "roman-empire",
    behavior: "behavior/historical-rome", description: "", prompt: "",
    teams: [
      circle("latium", "Latium", null),
      circle("rome", "Rome", "latium", true),
      home("rome-household", "House of the Valerii", "rome"),
      home("rome-insula", "House of the Julii", "rome"),
      site("rome-workplace", "Forum Archives", "rome", "archive"),
      site("rome-forum", "Forum Romanum", "rome", "plaza"),
      site("rome-curia", "Curia Julia", "rome", "city-hall"),
      site("rome-basilica", "Basilica Julia", "rome", "courthouse"),
      site("rome-temple", "Temple of Saturn", "rome", "temple"),
      site("rome-amphitheater", "Flavian Amphitheater", "rome", "stadium"),
      site("rome-thermae", "Baths of Trajan", "rome", "baths"),
      circle("ostia", "Ostia", "latium", true),
      home("ostia-household", "House of the Claudii", "ostia"),
      site("ostia-workplace", "Harbor Granary", "ostia", "granary"),
      circle("campania", "Campania", null),
      circle("pompeii", "Pompeii", "campania", true),
      home("pompeii-household", "House of the Cornelii", "pompeii"),
      site("pompeii-workplace", "Fullers' Workshop", "pompeii", "textiles"),
    ],
    people: [
      agent("tessera-01", "TESSERA-01", "Archivist", ["rome-household", "rome-workplace"]),
      agent("stylus-02", "STYLUS-02", "Surveyor", ["rome-household", "rome-workplace", "ostia-workplace"]),
      agent("anchora-03", "ANCHORA-03", "Harbor clerk", ["ostia-household", "ostia-workplace"]),
      agent("modius-04", "MODIUS-04", "Grain steward", ["ostia-household", "ostia-workplace"]),
      agent("tinctor-05", "TINCTOR-05", "Dyer", ["pompeii-household", "pompeii-workplace"]),
      agent("mercator-06", "MERCATOR-06", "Cloth merchant", ["pompeii-household", "pompeii-workplace"]),
      agent("curator-07", "CURATOR-07", "Forum steward", ["rome-insula", "rome-forum"]),
      agent("toga-08", "TOGA-08", "Senator", ["rome-insula", "rome-curia"]),
      agent("iudex-09", "IUDEX-09", "Judge", ["rome-insula", "rome-basilica"]),
      agent("flamen-10", "FLAMEN-10", "Priest", ["rome-insula", "rome-temple"]),
      agent("lanista-11", "LANISTA-11", "Games master", ["rome-insula", "rome-amphitheater"]),
      agent("balneator-12", "BALNEATOR-12", "Bath attendant", ["rome-insula", "rome-thermae"]),
    ],
    relations: [],
  };
}
