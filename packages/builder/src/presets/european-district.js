import { teamFields } from "../core/index.js";
import { familyPresets } from "./family-presets.js";
import { summitWorld } from "../summit/index.js";

export function europeanDistrict() {
  const summit = summitWorld("G7");
  const group = (id, name, parentId, color, props) => ({ ...teamFields(id, name, parentId, color), ...props });
  const district = group("lakeside", "Lakeside neighborhood", null, "green", {
    groupType: "Circle",
    mapSymbol: "district",
    sceneRenderer: "city",
  });
  const venue = group("summit-venue", "G7 summit venue", district.id, "gold", {
    groupType: "Organization",
    mapSymbol: "office",
    buildingUse: "summit",
    sceneRenderer: "summit",
  });
  const hospital = group("hospital", "Lakeside Hospital", district.id, "green", {
    groupType: "Organization",
    mapSymbol: "office",
    buildingUse: "hospital",
    sceneRenderer: "building",
  });
  const airport = group("airport", "Regional Airport", district.id, "blue", {
    groupType: "Organization",
    mapSymbol: "office",
    buildingUse: "airport",
    sceneRenderer: "building",
  });
  const clinic = group("clinical-team", "Clinical team", hospital.id, "green", { groupType: "Team" });
  const terminal = group("terminal-team", "Terminal operations", airport.id, "blue", { groupType: "Team" });
  const world = {
    id: "european-summit-district",
    name: "European summit neighborhood",
    projectType: "society",
    liveSession: { publicTransport: { buses: {}, rail: { mode: "tram" } } },
    description:
      "A fictional European neighborhood hosts a G7 meeting. Its residents share households and workplaces.",
    sceneRenderer: "city",
    cityLandscape: "park",
    teams: [
      district,
      venue,
      hospital,
      airport,
      clinic,
      terminal,
      ...summit.teams.map((t) => ({ ...t, parentId: t.parentId || venue.id })),
    ],
    people: summit.people,
    relations: [...summit.relations],
  };
  for (const f of structuredClone(familyPresets)) {
    const home = f.teams.find((t) => t.id === f.root);
    home.parentId = district.id;
    delete home.position;
    world.teams.push(home);
    world.people.push(...f.people);
    world.relations.push(...f.relations.map((r) => ({ ...r, id: home.id + "-" + r.id })));
  }
  for (const [id, team, role, mode, minutes] of [
    ["quill-3", clinic, "Nurse", "Walk", 15],
    ["moss-4", clinic, "Physician", "Bicycle", 12],
    ["dial-6", terminal, "Passenger services agent", "Bus", 35],
    ["lumen-7", terminal, "Terminal supervisor", "Tram", 25],
  ]) {
    const p = world.people.find((p) => p.id === id);
    const home = world.teams.find((g) => g.id === p.teamIds[0]).name,
      workplace = world.teams.find((g) => g.id === team.parentId).name;
    p.teamIds.push(team.id);
    p.role = role;
    p.trips = [
      { id: "out", from: home, to: workplace, departure: "07:30" },
      { id: "back", from: workplace, to: home, departure: "17:00" },
    ].map((trip) => ({ ...trip, mode, minutes, channels: [] }));
  }
  return world;
}
