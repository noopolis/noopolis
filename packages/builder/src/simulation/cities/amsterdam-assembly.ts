// Stopera Public Hearing: adult residents from Amsterdam's five central districts and municipal desks hold a
// public consultation (inspraakavond) at Amsterdam City Hall on the Magere Brug restoration.
import { commonArea, teamFields } from "@noopolis/model";
import type { Person, Society, Team } from "@noopolis/model";
import { amsterdamSociety } from "./amsterdam-society.ts";

interface DeskSpec {
  id: string;
  name: string;
  color: string;
  description: string;
  roles: readonly string[];
  testimony: (role: string, district: string) => string;
  proposal: string;
}

const DESKS: readonly DeskSpec[] = [
  {
    id: "council-secretariat",
    name: "Council Secretariat",
    color: "gold",
    description: "Municipal clerks and archivists recording testimony at the Stopera Magere Brug hearing.",
    roles: ["Council clerk", "Archivist"],
    testimony: (role, district) =>
      `As ${role.toLowerCase()} from ${district}, I am logging public submissions on the Magere Brug restoration schedule.`,
    proposal: "Publish the Magere Brug closure calendar and engineering drawings at the Stopera two weeks before work starts.",
  },
  {
    id: "bridges-transit",
    name: "Bridges & Transit",
    color: "blue",
    description: "Transit staff and bicycle mechanics assessing Amstel crossings while the Magere Brug is restored.",
    roles: ["Tram dispatcher", "Bus driver", "Tram driver", "Bike mechanic"],
    testimony: (role, district) =>
      `As ${role.toLowerCase()} from ${district}, I see daily bottlenecks whenever the Magere Brug approaches narrow.`,
    proposal: "Post clear cycle and GVB detour signs along Blauwbrug, Hogesluis and Weesperstraat before closing the Magere Brug.",
  },
  {
    id: "heritage-canals",
    name: "Heritage & Canals",
    color: "green",
    description: "Museum, church and library stewards reviewing the Magere Brug timber and lighting restoration.",
    roles: ["Curator", "Museum guide", "Exhibit technician", "Church volunteer", "Verger", "Library volunteer"],
    testimony: (role, district) =>
      `As ${role.toLowerCase()} from ${district}, I care about keeping the Magere Brug double-leaf timber structure faithful to 1934.`,
    proposal: "Keep the traditional white timber finish, warm bridge lights and Amstel canal clearance throughout the Magere Brug restoration.",
  },
];

const MODE_CONCERN: Record<string, string> = {
  Walk: "I walk across the Amstel near the Magere Brug and need a safe pedestrian detour via Blauwbrug.",
  Bicycle: "I cycle past the Magere Brug each day and need clearly marked bike ramps along the canal quays.",
  Bus: "I rely on local GVB buses near the Amstel and need temporary stop notices before the Magere Brug closes.",
  Tram: "I take the tram along Weesperstraat and need real-time diversion updates during the Magere Brug works.",
};

const MODE_PROPOSAL: Record<string, string> = {
  Walk: "Keep a lit walking route with step-free signage between Kerkstraat and Amstel during the Magere Brug restoration.",
  Bicycle: "Mark the Magere Brug cycle detour before both Amstel approaches and keep quay bike lanes free of scaffolding.",
  Bus: "Display the Magere Brug diversion timetable at every affected GVB bus shelter.",
  Tram: "Announce Magere Brug restoration reroutes on tram stop displays along Waterlooplein and Weesperplein.",
};

const MAX_ROOM_SIZE = 5;

const formatSlot = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export function amsterdamAssembly(districtCount = 5): Society {
  const city = amsterdamSociety();
  const allDistricts = city.teams.filter((t) => !t.parentId);
  if (!Number.isSafeInteger(districtCount) || districtCount < 1 || districtCount > allDistricts.length)
    throw Error("Choose between 1 and " + allDistricts.length + " Amsterdam districts.");
  const keptDistricts = allDistricts.slice(0, districtCount);
  const keptIds = new Set(keptDistricts.map((d) => d.id));
  const groups = new Map(city.teams.map((t) => [t.id, t]));
  const useDesks = districtCount === allDistricts.length;

  const root: Team = {
    ...teamFields("amsterdam-assembly", "Stopera Public Hearing", null, "gold"),
    groupType: "Organization",
    description: "Adult Amsterdam residents and municipal desks hold a public consultation at the Stopera on the Magere Brug restoration.",
    dynamics: "Each panel sends its speakers to the lectern in staggered turns to testify and propose restoration safeguards.",
  };

  const districtTeams: Team[] = keptDistricts.map((district): Team => ({
    ...teamFields(district.id, district.name, root.id, district.color),
    groupType: "Team",
    description: "Adult residents speaking for " + district.name + " at the Magere Brug restoration hearing.",
  }));
  const deskTeams: Team[] = useDesks
    ? DESKS.map((desk): Team => ({
        ...teamFields(desk.id, desk.name, root.id, desk.color),
        groupType: "Team",
        description: desk.description,
      }))
    : [];

  const roomCounts = new Map<string, number>();
  const deskByRole = new Map<string, DeskSpec>();
  if (useDesks) {
    for (const desk of DESKS) for (const role of desk.roles) deskByRole.set(role, desk);
  }

  const people: Person[] = [];
  for (const resident of city.people) {
    if (resident.householdRole === "child") continue;
    const home = groups.get(resident.teamIds[0] ?? "");
    const districtId = home?.parentId ?? "";
    if (!keptIds.has(districtId)) continue;
    const districtName = groups.get(districtId)?.name ?? districtId;
    const mode = resident.trips?.[0]?.mode ?? "Walk";

    const matchedDesk = deskByRole.get(resident.role);
    const deskFits = matchedDesk && (roomCounts.get(matchedDesk.id) ?? 0) < MAX_ROOM_SIZE;
    const panelId = deskFits ? matchedDesk.id : districtId;
    const slotIndex = roomCounts.get(panelId) ?? 0;
    if (slotIndex >= MAX_ROOM_SIZE) continue;
    roomCounts.set(panelId, slotIndex + 1);

    const lines: [string, string] = deskFits
      ? [matchedDesk.testimony(resident.role, districtName), matchedDesk.proposal]
      : [
          `As a ${resident.role.toLowerCase()} from ${districtName}, ${MODE_CONCERN[mode] ?? MODE_CONCERN["Walk"]!}`,
          MODE_PROPOSAL[mode] ?? MODE_PROPOSAL["Walk"]!,
        ];

    const lectern = commonArea(panelId);
    const depart = 9 * 60 + slotIndex * 8;
    const ret = depart + 12;
    const person: Person = {
      ...resident,
      teamIds: [panelId],
      instructions: "Testify at the Stopera public hearing on the Magere Brug restoration and state your proposal.",
      runtime: { name: "scripted-voice", options: { lines } },
      trips: [
        { id: "hear-testimony", from: panelId, to: lectern, departure: formatSlot(depart), minutes: 4, mode: "Walk", channels: [] },
        { id: "return-from-hearing", from: lectern, to: panelId, departure: formatSlot(ret), minutes: 4, mode: "Walk", channels: [] },
      ],
    };
    people.push(person);
  }

  const teams: Team[] = [root, ...districtTeams, ...deskTeams].filter(
    (t) => t.id === root.id || (roomCounts.get(t.id) ?? 0) > 0,
  );
  root.description = people.length + " adult Amsterdam residents and municipal staff hold a Stopera public hearing on the Magere Brug restoration.";

  const keptPeople = new Set(people.map((p) => p.id));
  return {
    id: "amsterdam-hearing",
    name: root.name,
    description: root.description,
    projectType: "organization",
    rootGroupId: root.id,
    sceneRenderer: "amsterdam",
    worldLayout: "amsterdam",
    teams,
    people,
    relations: city.relations.filter((r) => keptPeople.has(r.from) && keptPeople.has(r.to)),
  };
}
