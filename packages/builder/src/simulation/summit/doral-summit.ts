// The 21st G20 Leaders' Summit on the real Doral map (14 to 15 December 2026, Trump National Doral Miami): leaders
// in real ballrooms and villa lodges, motorcades on NW 36th St, NW 87th Ave and the Palmetto Expressway.
import type { Person, Society, Team } from "@noopolis/model";
import { summitWorld } from "./summit-worlds.ts";
import { attachDelegations, district, staffMember, staffTeam, trip, venue } from "./summit-venues.ts";

const DORAL_LODGES = ["lodge-1", "lodge-4", "lodge-6", "lodge-8", "courtyard-doral", "hyatt-doral", "marriott-villas"] as const;
// The first ten delegations have their rooms in the ballroom; the rest stay in the lodges and hotels around it.
const venueOf = (i: number): string => (i < 10 ? "legends-ballroom" : DORAL_LODGES[i % DORAL_LODGES.length] ?? "lodge-1");

/** 21st G20 Leaders' Summit at Trump National Doral Miami (14 to 15 December 2026) on the real Doral map. */
export function doralG20Summit(): Society {
  const base = summitWorld("G20");
  const { teams: delegations, people: leaders } = attachDelegations(
    base,
    venueOf,
    { place: "trump-spa", minutes: 10, mode: "Car" },
    (id, i) => {
      if (venueOf(i) === "legends-ballroom")
        return [
          trip("clubhouse-lunch", id, "trump-doral", "12:45", 8, "Walk"),
          trip("clubhouse-lunch-back", "trump-doral", id, "14:15", 8, "Walk"),
          trip("dinner-out", id, "trump-doral", "17:30", 8, "Walk"),
          trip("dinner-back", "trump-doral", id, "19:30", 8, "Walk"),
        ];
      // Motorcades along NW 36th St, NW 87th Ave and the resort drives into the Legends Ballroom plenary.
      return [
        trip("motorcade-in", id, "legends-ballroom", "10:" + String(30 + i).padStart(2, "0"), 14, "Car"),
        trip("clubhouse-lunch", "legends-ballroom", "trump-doral", "12:45", 8, "Walk"),
        trip("plenary-pm", "trump-doral", "legends-ballroom", "14:15", 8, "Walk"),
        trip("motorcade-out", "legends-ballroom", id, "18:00", 14, "Car"),
      ];
    },
  );

  const districts: Team[] = [
    district("doral-resort", "Trump National Doral Resort", "gold", "Resort grounds along NW 87th Ave holding the Legends Ballroom, Clubhouse, Spa and villa lodges."),
    district("downtown-doral", "Downtown Doral", "green", "City of Doral municipal centre north of the golf courses."),
    district("doral-corridor", "NW 36th St & Palmetto Corridor", "blue", "Primary motorcade corridor linking Miami International Airport, FL-826 Palmetto Expressway and Doral delegation hotels."),
  ];
  const venues: Team[] = [
    venue("legends-ballroom", "Legends Ballroom · G20 Plenary", "doral-resort", "gold", "summit", "Resort ballroom at Trump National Doral holding the G20 plenary and bilateral breakout salons."),
    venue("trump-doral", "Trump National Doral Clubhouse", "doral-resort", "gold", "office", "Main resort clubhouse overlooking the Blue Monster 18th hole, housing the Crystal Ballroom."),
    venue("trump-spa", "Bilateral Retreat Pavilion", "doral-resort", "green", "office", "The Trump Spa pavilion hosting quiet G20 bilateral consultations."),
    venue("lodge-1", "Villa Lodge 1 · Delegations", "doral-resort", "blue", "office", "Resort villa lodge housing G20 delegation suites."),
    venue("lodge-4", "Villa Lodge 4 · Delegations", "doral-resort", "blue", "office", "Resort villa lodge overlooking the golf course."),
    venue("lodge-6", "Villa Lodge 6 · Delegations", "doral-resort", "blue", "office", "Resort villa lodge hosting visiting ministries."),
    venue("lodge-8", "Villa Lodge 8 · Delegations", "doral-resort", "blue", "office", "Resort villa lodge near the north practice greens."),
    venue("doral-city-hall", "Doral City Hall", "downtown-doral", "green", "city-hall", "City of Doral civic headquarters coordinating local traffic closures and perimeter support."),
    venue("marriott-villas", "Marriott's Villas · Sherpas", "doral-corridor", "blue", "office", "Adjacent resort villas along NW 87th Ave hosting sherpa teams and media."),
    venue("courtyard-doral", "Courtyard Doral · Delegation Hotel", "doral-corridor", "coral", "office", "Delegation and press hotel along NW 36th Street near the Palmetto Expressway."),
    venue("hyatt-doral", "Hyatt Place Doral · Motorcade Staging", "doral-corridor", "coral", "office", "NW 36th Street corridor hotel staging arriving delegations."),
  ];
  const supportTeams: Team[] = [
    staffTeam("g20-protocol", "U.S. Host Protocol", "trump-doral", "gold", "Protocol and bilateral scheduling team inside the Doral Clubhouse."),
    staffTeam("g20-bilaterals", "Bilateral Retreat Secretariat", "trump-spa", "green", "Diplomatic aides coordinating private bilateral meetings at the Spa pavilion."),
    staffTeam("g20-security", "Doral Motorcade & Perimeter Control", "doral-city-hall", "green", "Traffic and motorcade coordination across NW 36th St, NW 87th Ave and FL-826."),
  ];
  const supportPeople: Person[] = [
    staffMember("doral-protocol-lead", "David Vance", "Chief of Protocol", ["g20-protocol"], "Manages bilateral rooms between the Clubhouse and the Legends Ballroom.", "Keep all 21 G20 delegations moving smoothly between sessions.", [
      trip("ballroom-check", "trump-doral", "legends-ballroom", "08:00", 6, "Walk"),
      trip("spa-check", "legends-ballroom", "trump-spa", "11:00", 6, "Walk"),
      trip("clubhouse-back", "trump-spa", "trump-doral", "13:00", 6, "Walk"),
    ]),
    staffMember("doral-bilat-aide", "Hannah Brooks", "Bilateral Coordinator", ["g20-bilaterals"], "Prepares quiet bilateral rooms at the resort spa pavilion.", "Ready meeting rooms and translation links for leaders.", [
      trip("bilat-sync", "trump-spa", "legends-ballroom", "08:30", 6, "Walk"),
      trip("bilat-return", "legends-ballroom", "trump-spa", "10:15", 6, "Walk"),
    ]),
    staffMember("doral-motorcade-coord", "Maria Alvarez", "Motorcade Liaison", ["g20-security"], "Coordinates rolling closures along NW 36th Street and NW 87th Avenue.", "Clear motorcade corridors between the Palmetto Expressway and the resort gate.", [
      trip("corridor-sweep", "doral-city-hall", "courtyard-doral", "07:45", 12, "Car"),
      trip("resort-gate", "courtyard-doral", "trump-doral", "09:15", 10, "Car"),
      trip("cityhall-return", "trump-doral", "doral-city-hall", "16:30", 10, "Car"),
    ]),
  ];

  const description = "21st G20 Leaders' Summit at Trump National Doral, Miami (14 to 15 December 2026). " + base.description;
  return {
    ...base,
    id: "g20-world",
    name: "G20 Summit, Trump National Doral",
    description,
    projectType: "society",
    sceneRenderer: "doral",
    worldLayout: "doral",
    behavior: "behavior/modern-city",
    liveSession: {
      publicTransport: { buses: {} },
    },
    teams: [...districts, ...venues, ...delegations, ...supportTeams],
    people: [...leaders, ...supportPeople],
    relations: [
      { id: "doral-protocol-security", from: "doral-protocol-lead", to: "doral-motorcade-coord", type: "Coordinates with", note: "Synchronizes delegation motorcade arrivals." },
    ],
    prompt:
      base.prompt +
      "\n## Summit venue\n\n21st G20 Leaders' Summit, 14 to 15 December 2026, Trump National Doral Miami, Doral, Florida, USA.\n",
  };
}
