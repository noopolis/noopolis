import { teamFields } from "./model.js";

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
const membership = {
  G7: "[G7 delegations](https://www.diplomatie.gouv.fr/en/priorites-et-actions/grands-dossiers/la-presidence-francaise-du-g7-2026)",
  G20: "[G20 membership](https://www.international.gc.ca/world-monde/international_relations-relations_internationales/g20/index.aspx?lang=eng)",
};
const rosterDate = "20 October 2026";
const g7 = new Set(["Canada", "France", "Germany", "Italy", "Japan", "United Kingdom", "United States"]);
const countries = [
  ["Argentina", "Javier Milei", "President"],
  ["Australia", "Anthony Albanese", "Prime Minister"],
  ["Brazil", "Luiz Inácio Lula da Silva", "President"],
  ["Canada", "Mark Carney", "Prime Minister"],
  ["China", "Xi Jinping", "President"],
  ["France", "Emmanuel Macron", "President"],
  ["Germany", "Friedrich Merz", "Federal Chancellor"],
  ["India", "Narendra Modi", "Prime Minister"],
  ["Indonesia", "Prabowo Subianto", "President"],
  ["Italy", "Giorgia Meloni", "Prime Minister"],
  ["Japan", "Sanae Takaichi", "Prime Minister"],
  ["Mexico", "Claudia Sheinbaum Pardo", "President"],
  ["Russia", "Vladimir Putin", "President"],
  ["Saudi Arabia", "Mohammed bin Salman", "Crown Prince and Prime Minister"],
  ["South Africa", "Cyril Ramaphosa", "President"],
  ["South Korea", "Lee Jae Myung", "President"],
  ["Türkiye", "Recep Tayyip Erdoğan", "President"],
  ["United Kingdom", "Andy Burnham", "Prime Minister"],
  ["United States", "Donald Trump", "President"],
];
const europeanUnion = {
  name: "European Union",
  representatives: [
    ["António Costa", "President of the European Council"],
    ["Ursula von der Leyen", "President of the European Commission"],
  ],
  dynamics: "The two presidents represent the EU together within their respective mandates.",
};
const africanUnion = {
  name: "African Union",
  representatives: [
    ["Évariste Ndayishimiye", "Chairperson of the African Union"],
    ["Mahmoud Ali Youssouf", "Chairperson of the African Union Commission"],
  ],
  dynamics:
    "The chairperson of the Union represents the AU at the leaders’ table with assistance from the Commission chairperson.",
  sources: [auRoster, auSeats],
};
const slug = (text) =>
  text
    .normalize("NFD")
    .replace(/\p{Mark}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");

export function summitWorld(
  forum,
  {
    date = rosterDate,
    leaders = {},
    nationalSource = nationalRoster,
    membershipSource = membership[forum],
    euSources = [euRoster, euNames],
  } = {},
) {
  const seats = countries
    .filter(([name]) => forum === "G20" || g7.has(name))
    .map(([name, person, role]) => ({
      name,
      representatives: [[leaders[name] || person, role]],
    }));
  seats.push(europeanUnion);
  if (forum === "G20") seats.push(africanUnion);
  const coverage =
    forum === "G7" ? "7 countries and the European Union" : "19 countries, the European Union and the African Union";
  const description = coverage + ". Officeholders on " + date + ".";
  const project = {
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
        [nationalSource, membershipSource, ...euSources, ...(forum === "G20" ? [auRoster, auSeats] : [])].join("\n\n"),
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
    const members = seat.representatives.map(([name, role]) => ({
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
      description: status + " at the " + forum + " table. Roster of " + date + ".",
      dynamics,
      mode: seat === europeanUnion ? "swarm" : "hierarchical",
      leadId: seat === europeanUnion ? null : members[0].id,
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

export const summitWorlds = [summitWorld("G7"), summitWorld("G20")];
