import { teamFields, type Person, type Society } from "@noopolis/model";

export type Forum = "G7" | "G20";
export interface SummitOptions {
  date?: string;
  leaders?: Record<string, string>;
  nationalSource?: string;
  membershipSource?: string;
  euSources?: string[];
}
interface Seat {
  name: string;
  shortLabel?: string;
  representatives: [name: string, role: string][];
  dynamics?: string;
  sources?: string[];
}

const nationalRoster =
  "[UN Protocol officeholders](https://www.un.org/dgacm/sites/www.un.org.dgacm/files/Documents_Protocol/hspmfmlist.pdf)";
const euRoster =
  "[EU representation at international summits](https://www.consilium.europa.eu/en/european-council/international-summits-involving-the-eu/)";
const euNames =
  "[European Council and Commission presidents](https://www.consilium.europa.eu/en/meetings/international-summit/2026/06/15-17/)";
const auRoster =
  "[African Union chairs for 2026](https://au.int/en/pressreleases/20260214/au-elects-new-chair-union-year-2026-and-prioritises-water-security)";
const auSeats =
  "[African Union representation at the G20](https://au.int/en/pressreleases/20260428/au-member-states-convene-advance-africas-2026-g20-priorities-aligned-agenda-0)";
const membership: Record<Forum, string> = {
  G7: "[G7 delegations](https://www.diplomatie.gouv.fr/en/priorites-et-actions/grands-dossiers/la-presidence-francaise-du-g7-2026)",
  G20: "[G20 membership](https://www.international.gc.ca/world-monde/international_relations-relations_internationales/g20/index.aspx?lang=eng)",
};
const rosterDate = "20 October 2026";
const g7 = new Set(["Canada", "France", "Germany", "Italy", "Japan", "United Kingdom", "United States"]);
const countries: [name: string, shortLabel: string, person: string, role: string][] = [
  ["Argentina", "ARG", "Javier Milei", "President"],
  ["Australia", "AUS", "Anthony Albanese", "Prime Minister"],
  ["Brazil", "BRA", "Luiz Inácio Lula da Silva", "President"],
  ["Canada", "CAN", "Mark Carney", "Prime Minister"],
  ["China", "CHN", "Xi Jinping", "President"],
  ["France", "FRA", "Emmanuel Macron", "President"],
  ["Germany", "DEU", "Friedrich Merz", "Federal Chancellor"],
  ["India", "IND", "Narendra Modi", "Prime Minister"],
  ["Indonesia", "IDN", "Prabowo Subianto", "President"],
  ["Italy", "ITA", "Giorgia Meloni", "Prime Minister"],
  ["Japan", "JPN", "Sanae Takaichi", "Prime Minister"],
  ["Mexico", "MEX", "Claudia Sheinbaum Pardo", "President"],
  ["Russia", "RUS", "Vladimir Putin", "President"],
  ["Saudi Arabia", "SAU", "Mohammed bin Salman", "Crown Prince and Prime Minister"],
  ["South Africa", "ZAF", "Cyril Ramaphosa", "President"],
  ["South Korea", "KOR", "Lee Jae Myung", "President"],
  ["Türkiye", "TUR", "Recep Tayyip Erdoğan", "President"],
  ["United Kingdom", "GBR", "Andy Burnham", "Prime Minister"],
  ["United States", "USA", "Donald Trump", "President"],
];
const europeanUnion: Seat = {
  name: "European Union",
  representatives: [
    ["António Costa", "President of the European Council"],
    ["Ursula von der Leyen", "President of the European Commission"],
  ],
  dynamics: "The two presidents represent the EU together within their respective mandates.",
};
const africanUnion: Seat = {
  name: "African Union",
  representatives: [
    ["Évariste Ndayishimiye", "Chairperson of the African Union"],
    ["Mahmoud Ali Youssouf", "Chairperson of the African Union Commission"],
  ],
  dynamics:
    "The chairperson of the Union represents the AU at the leaders’ table with assistance from the Commission chairperson.",
  sources: [auRoster, auSeats],
};
const slug = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{Mark}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");

export function summitWorld(
  forum: Forum,
  {
    date = rosterDate,
    leaders = {},
    nationalSource = nationalRoster,
    membershipSource = membership[forum],
    euSources = [euRoster, euNames],
  }: SummitOptions = {},
): Society {
  const seats: Seat[] = countries
    .map(([name, shortLabel, person, role]): Seat => ({
      name,
      shortLabel,
      representatives: [[leaders[name] || person, role]],
    }))
    .filter(({ name }) => forum === "G20" || g7.has(name));
  seats.push(europeanUnion);
  if (forum === "G20") seats.push(africanUnion);
  const coverage =
    forum === "G7"
      ? "7 countries and the European Union"
      : "19 countries, the European Union and the African Union";
  const description = coverage + ". Officeholders on " + date + ".";
  const project: Society = {
    sceneRenderer: "summit",
    id: forum.toLowerCase() + "-world",
    name: forum + " world",
    description,
    teams: [],
    people: [],
    relations: [],
    prompt:
      [
        "# " + forum + " world",
        description,
        "Each delegation is a peer at a simulated leaders’ table. Use the listed public offices for the scenario. Summit attendance varies by meeting.",
        "## Roster sources",
        [nationalSource, membershipSource, ...euSources, ...(forum === "G20" ? [auRoster, auSeats] : [])].join(
          "\n\n",
        ),
      ].join("\n\n") + "\n",
  };
  const columns = forum === "G7" ? 3 : 5;
  for (const [i, seat] of seats.entries()) {
    const id = slug(seat.name);
    const union = seat === europeanUnion || seat === africanUnion;
    const status = union
      ? forum === "G7"
        ? "Participating regional union"
        : "Regional union member"
      : "Member country";
    const dynamics =
      seat.dynamics || "The national representative speaks for the delegation in the simulated discussion.";
    const sources = seat === europeanUnion ? euSources : seat.sources || [nationalSource];
    const members = seat.representatives.map(([name, role]): Person => ({
      id: slug(name),
      name,
      role,
      teamIds: [id],
      tools: [],
      ...(seat.representatives.length === 1 ? { position: { x: 99, y: 68 } } : {}),
      story: name + " holds the office of " + role + " in the " + date + " roster for " + seat.name + ".",
      goal: "Prepare a briefing for " + seat.name + " on the issue under discussion.",
      instructions:
        "Use the public mandate of the office. Cite available evidence, label scenario assumptions and keep deliberations inside the simulation.",
    }));
    project.people.push(...members);
    project.teams.push({
      ...teamFields(id, seat.name, null, union ? "green" : "blue"),
      groupType: "Organization",
      summitRole: "delegation",
      shortLabel: seat.shortLabel || (seat === europeanUnion ? "EU" : "AU"),
      description: status + " at the " + forum + " table. Roster of " + date + ".",
      dynamics,
      mode: seat === europeanUnion ? "swarm" : "hierarchical",
      leadId: seat === europeanUnion ? null : (members[0]?.id ?? null),
      position: { x: (i % columns) * 380, y: Math.floor(i / columns) * 250 },
      prompt:
        [
          "# " + seat.name,
          status + " at the " + forum + " table on " + date + ".",
          dynamics,
          members.map((p) => "- " + p.name + ", " + p.role).join("\n"),
          [membershipSource, ...sources].join("\n\n"),
        ].join("\n\n") + "\n",
    });
  }
  return project;
}

export const summitWorlds: Society[] = [summitWorld("G7"), summitWorld("G20")];
