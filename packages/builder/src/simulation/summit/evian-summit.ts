// The 52nd G7 Summit on the real Évian-les-Bains map (15 to 17 June 2026, Hôtel Royal, Lake Geneva), and the town
// that hosts it: residents, Rue Nationale shops, the CGN ferry pier and the security perimeter.
import { teamFields, type Person, type Relation, type Society, type Team } from "@noopolis/model";
import { summitWorld } from "./summit-worlds.ts";
import { attachDelegations, district, household, staffMember, staffTeam, trip, venue } from "./summit-venues.ts";

/** 52nd G7 Summit in Evian-les-Bains (15 to 17 June 2026) on the real Lake Geneva map. */
export function evianG7Summit(): Society {
  const base = summitWorld("G7");
  const { teams: delegations, people: leaders } = attachDelegations(
    base,
    () => "hotel-royal",
    { place: "hotel-ermitage", minutes: 6, mode: "Car" },
    // Press statements at the Palais Lumière, odd delegations before lunch and even ones after it, then everyone
    // drives down to the casino for the working dinner.
    (id, i) => [
      trip("press-statement", id, "palais-lumiere", i % 2 ? "11:00" : "14:00", 12, "Car"),
      trip("press-back", "palais-lumiere", id, i % 2 ? "12:15" : "15:15", 12, "Car"),
      trip("dinner-out", id, "casino-evian", "18:30", 12, "Car"),
      trip("dinner-back", "casino-evian", id, "21:00", 12, "Car"),
    ],
  );

  const districts: Team[] = [
    district("evian-resort", "Évian Resort Hillside", "gold", "Wooded hillside park above Lake Geneva holding Hôtel Royal and Hôtel Ermitage."),
    district("evian-lakefront", "Quai Besson & Lakefront", "blue", "Lake Geneva waterfront holding Palais Lumière, Casino d'Évian, Mairie and the CGN ferry pier."),
  ];
  const venues: Team[] = [
    venue("hotel-royal", "Hôtel Royal · G7 Plenary", "evian-resort", "gold", "summit", "1909 Belle Epoque palace overlooking Lake Geneva, hosting the G7 plenary and bilateral rooms."),
    venue("hotel-ermitage", "Hôtel Ermitage · Delegations", "evian-resort", "blue", "office", "Hillside Evian Resort hotel hosting G7 sherpas and delegation offices."),
    venue("palais-lumiere", "Palais Lumière · Press Centre", "evian-lakefront", "coral", "press", "1902 Belle Epoque hall on Quai Besson serving as the G7 International Press Centre."),
    venue("casino-evian", "Casino d'Évian", "evian-lakefront", "gold", "office", "Belle Epoque lakefront venue hosting the G7 leaders' working dinner."),
    venue("mairie-evian", "Mairie d'Évian-les-Bains", "evian-lakefront", "green", "city-hall", "Town hall on Quai Besson coordinating French host protocol and perimeter logistics."),
  ];
  const supportTeams: Team[] = [
    staffTeam("g7-sherpas", "Sherpa Secretariat", "hotel-ermitage", "blue", "G7 sherpa drafting and bilateral scheduling office."),
    staffTeam("g7-press", "International Press Corps", "palais-lumiere", "coral", "Accredited correspondents covering plenary briefings from Palais Lumière."),
    staffTeam("g7-protocol", "Host Protocol & Security", "mairie-evian", "green", "French G7 presidency protocol officers and perimeter coordinators."),
    staffTeam("g7-hospitality", "Gala & Cultural Reception", "casino-evian", "gold", "Hospitality hosts preparing the leaders' working dinner on the Lake Geneva promenade."),
  ];
  const supportPeople: Person[] = [
    staffMember("sherpa-lead", "Claire Valois", "Host Sherpa", ["g7-sherpas"], "Coordinates G7 communiqué drafts between Hôtel Ermitage and Hôtel Royal.", "Deliver revised communiqué drafts to the plenary room.", [
      trip("draft-in", "hotel-ermitage", "hotel-royal", "08:30", 8, "Walk"),
      trip("draft-back", "hotel-royal", "hotel-ermitage", "13:00", 8, "Walk"),
      trip("evening-brief", "hotel-ermitage", "palais-lumiere", "16:30", 12, "Car"),
      trip("evening-back", "palais-lumiere", "hotel-ermitage", "18:30", 12, "Car"),
    ]),
    staffMember("press-coord", "Marc Delacroix", "Press Centre Director", ["g7-press"], "Runs the briefing schedule at Palais Lumière on Quai Besson.", "Coordinate leaders' press conferences and wire dispatches.", [
      trip("pool-spray", "palais-lumiere", "hotel-royal", "08:45", 10, "Car"),
      trip("pool-back", "hotel-royal", "palais-lumiere", "10:15", 10, "Car"),
      trip("mairie-check", "palais-lumiere", "mairie-evian", "14:00", 5, "Walk"),
      trip("mairie-return", "mairie-evian", "palais-lumiere", "15:15", 5, "Walk"),
    ]),
    staffMember("press-correspondent", "Elena Rossi", "Diplomatic Correspondent", ["g7-press"], "Covers G7 bilateral outcomes from Palais Lumière and the lakefront.", "File verified briefings after each session.", [
      trip("royal-brief", "palais-lumiere", "hotel-royal", "09:30", 12, "Car"),
      trip("royal-return", "hotel-royal", "palais-lumiere", "11:30", 12, "Car"),
      trip("dinner-stakeout", "palais-lumiere", "casino-evian", "17:15", 6, "Walk"),
      trip("dinner-return", "casino-evian", "palais-lumiere", "19:30", 6, "Walk"),
    ]),
    staffMember("protocol-chief", "Jean-Luc Moreau", "Chief of Protocol", ["g7-protocol"], "Oversees motorcade arrivals and perimeter access across Évian-les-Bains.", "Keep summit movements running on schedule.", [
      trip("morning-royal", "mairie-evian", "hotel-royal", "08:15", 10, "Car"),
      trip("midday-palais", "hotel-royal", "palais-lumiere", "12:30", 10, "Car"),
      trip("afternoon-mairie", "palais-lumiere", "mairie-evian", "15:00", 5, "Walk"),
    ]),
    staffMember("casino-host", "Céline Laurent", "Gala Reception Director", ["g7-hospitality"], "Directs the lakeside leaders' dinner at Casino d'Évian.", "Prepare the waterfront salon for evening delegations.", [
      trip("venue-walk", "casino-evian", "mairie-evian", "10:00", 6, "Walk"),
      trip("venue-back", "mairie-evian", "casino-evian", "11:15", 6, "Walk"),
    ]),
  ];

  const description = "52nd G7 Summit at Hôtel Royal in Évian-les-Bains (15 to 17 June 2026) on Lake Geneva. " + base.description;
  return {
    ...base,
    id: "g7-world",
    name: "G7 Summit, Évian-les-Bains",
    description,
    projectType: "society",
    sceneRenderer: "evian",
    worldLayout: "evian",
    behavior: "behavior/modern-city",
    liveSession: {
      publicTransport: { buses: {} },
    },
    teams: [...districts, ...venues, ...delegations, ...supportTeams],
    people: [...leaders, ...supportPeople],
    relations: [
      { id: "sherpa-protocol", from: "sherpa-lead", to: "protocol-chief", type: "Coordinates with", note: "Aligns plenary timetable and arrivals." },
      { id: "press-coord-correspondent", from: "press-coord", to: "press-correspondent", type: "Assigns", note: "Coordinates press pool coverage." },
    ],
    prompt:
      base.prompt +
      "\n## Summit venue\n\n52nd G7 Summit, 15 to 17 June 2026, Hôtel Royal and Évian-les-Bains, Haute-Savoie, France.\n",
  };
}

/** Evian-les-Bains town hosting the 2026 G7 Summit: real residents, shops, CGN ferry and security perimeter. */
export function evianTownSummit(): Society {
  const g7 = evianG7Summit();
  const centre = district("evian-centre", "Rue Nationale & Town Centre", "green", "Pedestrian shopping street, town residences, primary school and SNCF railway station.");

  const townVenues: Team[] = [
    venue("evian-ferry", "Embarcadère CGN · Ferry Pier", "evian-lakefront", "blue", "office", "Rue du Port 2. CGN Lake Geneva ferry landing linking Évian-les-Bains and Lausanne-Ouchy."),
    venue("boulangerie-nationale", "Boulangerie de la Rue Nationale", "evian-centre", "coral", "cafe", "Rue Nationale 24. Neighbourhood bakery and morning café inside the lakeside town."),
    venue("pharmacie-centre", "Pharmacie du Lac", "evian-centre", "green", "clinic", "Rue Nationale 48. Town centre pharmacy serving residents during the summit perimeter."),
    {
      ...teamFields("ecole-centre", "École élémentaire du Centre", "evian-centre", "gold"),
      groupType: "Organization",
      mapSymbol: "school",
      description: "Avenue du Commandant Madelaine. Evian central primary school.",
    },
    venue("gare-evian", "Gare d'Évian-les-Bains", "evian-centre", "blue", "office", "SNCF regional railway terminus linking Evian to Thonon, Annemasse and Geneva."),
  ];
  const townTeams: Team[] = [
    staffTeam("ferry-crew", "CGN Ferry Operations", "evian-ferry", "blue", "Pier masters and deck crew running the Lake Geneva crossing to Lausanne."),
    staffTeam("bakery-staff", "Bakery Team", "boulangerie-nationale", "coral", "Bakers and counter staff serving morning commuters."),
    staffTeam("perimeter-gendarmerie", "Security Perimeter Command", "mairie-evian", "green", "Gendarmerie officers managing access checkpoints between the lakefront and Hôtel Royal."),
    staffTeam("school-faculty", "Teaching Staff", "ecole-centre", "gold", "Primary teachers running classes during summit week."),
    staffTeam("station-staff", "SNCF Station Desk", "gare-evian", "blue", "Station agents guiding travellers and press arrivals."),
  ];

  const households: Team[] = [
    household("favre-household", "Famille Favre", "evian-centre", "green", "Rue Nationale 18. Town centre apartment above the pedestrian lane."),
    household("mercier-household", "Famille Mercier", "evian-lakefront", "blue", "Quai Charles-Albert Besson 12. Lakefront flat overlooking the CGN ferry pier."),
    household("blanc-household", "Famille Blanc", "evian-centre", "coral", "Rue du Port 14. Savoyard townhouse near the harbour and bakery."),
    household("rochat-household", "Famille Rochat", "evian-centre", "blue", "Rue Nationale 62. Family home within walking distance of the primary school."),
    household("girard-household", "Famille Girard", "evian-resort", "gold", "Boulevard du Royal 8. Hillside villa near the summit perimeter road."),
  ];

  const residents: Person[] = [
    staffMember("sophie-favre", "Sophie Favre", "Baker", ["favre-household", "bakery-staff"], "Runs the Rue Nationale bakery opening before dawn.", "Bake morning loaves for residents and press.", [
      trip("bake-in", "favre-household", "boulangerie-nationale", "07:15", 8, "Walk"),
      trip("bake-out", "boulangerie-nationale", "favre-household", "15:30", 8, "Walk"),
    ], "adult"),
    staffMember("lucas-favre", "Lucas Favre", "Student", ["favre-household", "ecole-centre"], "Walks to École élémentaire du Centre past the summit barricades.", "Attend classes and return home.", [
      trip("school-in", "favre-household", "ecole-centre", "08:05", 10, "Walk"),
      trip("school-out", "ecole-centre", "favre-household", "16:15", 10, "Walk"),
    ], "child"),
    staffMember("henri-mercier", "Henri Mercier", "CGN Ferry Captain", ["mercier-household", "ferry-crew"], "Pilots Lake Geneva commuter crossings from the Evian pier.", "Keep the Lausanne-Evian ferry dock running smoothly.", [
      trip("pier-in", "mercier-household", "evian-ferry", "07:25", 6, "Walk"),
      trip("pier-lunch", "evian-ferry", "boulangerie-nationale", "12:15", 6, "Walk"),
      trip("pier-back", "boulangerie-nationale", "evian-ferry", "13:05", 6, "Walk"),
      trip("pier-home", "evian-ferry", "mercier-household", "17:30", 6, "Walk"),
    ], "adult"),
    staffMember("camille-mercier", "Camille Mercier", "Municipal Clerk", ["mercier-household", "g7-protocol"], "Issues resident passes for the summit security zone at Mairie d'Évian.", "Help local residents cross perimeter checkpoints smoothly.", [
      trip("clerk-in", "mercier-household", "mairie-evian", "08:00", 8, "Walk"),
      trip("clerk-out", "mairie-evian", "mercier-household", "17:00", 8, "Walk"),
    ], "adult"),
    staffMember("antoine-blanc", "Antoine Blanc", "Gendarmerie Officer", ["blanc-household", "perimeter-gendarmerie"], "Coordinates security checkpoints on the hillside approach to Hôtel Royal.", "Maintain a calm, orderly security perimeter.", [
      trip("brief-mairie", "blanc-household", "mairie-evian", "07:30", 8, "Walk"),
      trip("patrol-royal", "mairie-evian", "hotel-royal", "09:00", 12, "Car"),
      trip("patrol-back", "hotel-royal", "mairie-evian", "15:00", 12, "Car"),
      trip("shift-end", "mairie-evian", "blanc-household", "18:00", 8, "Walk"),
    ], "adult"),
    staffMember("claire-blanc", "Claire Blanc", "Pharmacist", ["blanc-household", "pharmacie-centre"], "Advises Evian residents and visiting staff at Pharmacie du Lac.", "Keep the town pharmacy stocked and open.", [
      trip("pharm-in", "blanc-household", "pharmacie-centre", "08:20", 10, "Walk"),
      trip("pharm-out", "pharmacie-centre", "blanc-household", "17:45", 10, "Walk"),
    ], "adult"),
    staffMember("nadia-rochat", "Nadia Rochat", "Primary Teacher", ["rochat-household", "school-faculty"], "Teaches at École élémentaire du Centre.", "Guide pupils through summit week in Evian.", [
      trip("teach-in", "rochat-household", "ecole-centre", "07:50", 10, "Walk"),
      trip("teach-out", "ecole-centre", "rochat-household", "16:30", 10, "Walk"),
    ], "adult"),
    staffMember("paul-rochat", "Paul Rochat", "Station Agent", ["rochat-household", "station-staff"], "Welcomes regional SNCF rail passengers at Gare d'Évian-les-Bains.", "Direct press and commuters from the railway terminus.", [
      trip("rail-in", "rochat-household", "gare-evian", "07:40", 12, "Bus"),
      trip("rail-out", "gare-evian", "rochat-household", "16:50", 12, "Bus"),
    ], "adult"),
    staffMember("julie-girard", "Julie Girard", "Hotel Concierge", ["girard-household", "g7-sherpas"], "Coordinates hospitality logistics for visiting G7 staff on the hillside.", "Assist delegates moving between Hôtel Ermitage and Hôtel Royal.", [
      trip("hotel-in", "girard-household", "hotel-ermitage", "07:45", 8, "Walk"),
      trip("royal-errand", "hotel-ermitage", "hotel-royal", "10:30", 8, "Walk"),
      trip("hotel-home", "hotel-royal", "girard-household", "17:15", 8, "Walk"),
    ], "adult"),
    staffMember("thomas-girard", "Thomas Girard", "Hospitality Host", ["girard-household", "casino-evian"], "Prepares the lakeside gala salon at Casino d'Évian.", "Prepare the waterfront venue for the evening leaders' dinner.", [
      trip("casino-in", "girard-household", "casino-evian", "08:30", 12, "Walk"),
      trip("casino-out", "casino-evian", "girard-household", "19:30", 12, "Walk"),
    ], "adult"),
  ];

  const familyRelations: Relation[] = [
    { id: "favre-care", from: "sophie-favre", to: "lucas-favre", type: "Cares for", note: "Parent and child on Rue Nationale." },
    { id: "mercier-pair", from: "henri-mercier", to: "camille-mercier", type: "Is partnered with", note: "Lakefront household on Quai Besson." },
    { id: "blanc-pair", from: "antoine-blanc", to: "claire-blanc", type: "Is partnered with", note: "Household near Rue du Port." },
    { id: "rochat-pair", from: "nadia-rochat", to: "paul-rochat", type: "Is partnered with", note: "Household on Rue Nationale." },
    { id: "girard-pair", from: "julie-girard", to: "thomas-girard", type: "Is partnered with", note: "Hillside household on Boulevard du Royal." },
  ];

  return {
    ...g7,
    id: "european-summit-district",
    name: "Évian-les-Bains · Summit Town",
    description:
      "Real Évian-les-Bains hosting the 2026 G7 Summit (15 to 17 June 2026): residents, Rue Nationale shops, CGN Lake Geneva ferry pier, gendarmerie security perimeter, Palais Lumière press centre and Hôtel Royal.",
    teams: [...g7.teams, centre, ...townVenues, ...townTeams, ...households],
    people: [...g7.people, ...residents],
    relations: [...g7.relations, ...familyRelations],
  };
}

