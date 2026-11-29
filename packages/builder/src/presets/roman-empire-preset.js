import { teamFields } from "../core/index.js";

const provinces = [
  ["latium", "Latium", [
    ["rome", "Rome", "Forum Archives", "Valerii", "TESSERA-01", "STYLUS-02", "Archivist", "Surveyor", "archive"],
    ["ostia", "Ostia", "Harbor Granary", "Claudii", "ANCHORA-03", "MODIUS-04", "Harbor clerk", "Grain steward", "granary"],
  ]],
  ["campania", "Campania", [
    ["pompeii", "Pompeii", "Fullers' Workshop", "Cornelii", "TINCTOR-05", "MERCATOR-06", "Dyer", "Cloth merchant", "textiles"],
  ]],
];

export function romanEmpire() {
  const project = {
    id: "roman-empire", name: "Roman Empire", projectType: "society",
    sceneRenderer: "roman-empire", cityArchitecture: "roman",
    description: "Follow families and workplaces from Rome to Ostia and Pompeii. This fictional society uses a schematic map inspired by Roman Italy.",
    prompt: "# Roman Empire\n\nA fictional society inspired by Roman Italy. Neighbors, families and colleagues share news and coordinate their work in the cities they call home.\n",
    teams: [], people: [], relations: [],
  };
  for (const [id, name, cities] of provinces) {
    project.teams.push({
      ...teamFields(id, name, null, "gold"), groupType: "Circle", mapSymbol: "district",
      description: "An illustrative province containing " + cities.map((city) => city[1]).join(" and ") + ".",
    });
    for (const [city, cityName, place, family, first, second, firstRole, secondRole, buildingUse] of cities) {
      const home = city + "-household", work = city + "-workplace";
      project.teams.push(
        { ...teamFields(city, cityName, id, "coral"), groupType: "Circle", mapSymbol: "district",
          sceneRenderer: "metropolis",
          description: "Explore the households and workplaces of " + cityName + "." },
        { ...teamFields(home, "House of the " + family, city, "gold"), groupType: "Household", mapSymbol: "house" },
        { ...teamFields(work, place, city, "green"), groupType: "Organization", mapSymbol: "office", buildingUse },
      );
      const residents = [[first, firstRole], [second, secondRole]].map(([resident, role]) => ({
        id: resident.toLowerCase().replaceAll(" ", "-"), name: resident, role, householdRole: "adult",
        teamIds: [home, work], tools: [], goal: "", instructions: "",
        story: resident + " lives in " + cityName + " and works at the " + place + ".",
      }));
      project.people.push(...residents);
      project.relations.push({
        id: city + "-family", from: residents[0].id, to: residents[1].id,
        type: "Is family of", note: "They live in the same household in " + cityName + ".",
      });
    }
  }
  const traveler = project.people.find((person) => person.id === "stylus-02");
  traveler.teamIds.push("ostia-workplace");
  traveler.story += " This agent also surveys storage and roads for the Harbor Granary at Ostia.";
  return project;
}
