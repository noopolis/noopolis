// Almagro, Buenos Aires: four quarters of the barrio between Avenida Corrientes and Avenida Rivadavia with 20
// households in its PH flats and casas chorizo. Every workplace, school and park is a real mapped place, anchored
// in city.json (`anchors`); the colectivos and the Subte A run from the city's baked transit lines.
import {
  teamFields,
  type OutdoorPlace, type Person, type Relation, type Society, type Team, type Trip,
} from "@noopolis/model";
import { cityTransitLineSpecs } from "../../worlds/contract/index.ts";

interface Site { id: string; name: string; use?: string; role: string }
interface QuarterSpec { id: string; name: string; color: string; school: Site; workplaces: readonly Site[]; park: { id: string; name: string } }

const QUARTERS: readonly QuarterSpec[] = [
  {
    id: "diaz-velez",
    name: "Plaza Almagro & Díaz Vélez",
    color: "green",
    school: { id: "colegio-mariano-moreno", name: "Colegio 03 Mariano Moreno", role: "Teacher" },
    workplaces: [
      { id: "carrefour-diaz-velez", name: "Carrefour Market", use: "market", role: "Cashier" },
      { id: "hospital-italiano", name: "Hospital Italiano de Buenos Aires", use: "clinic", role: "Nurse" },
      { id: "felipe-fort", name: "La Delicia Felipe Fort", use: "workshop", role: "Chocolatier" },
    ],
    park: { id: "plaza-almagro", name: "Plaza Almagro" },
  },
  {
    id: "yrigoyen",
    name: "Hipólito Yrigoyen & San Carlos",
    color: "gold",
    school: { id: "instituto-cardoso", name: "Instituto Cardoso", role: "Teacher" },
    workplaces: [
      { id: "la-sud-america", name: "La Sud America", use: "cafe", role: "Baker" },
      { id: "pizzeria-los-hermanos", name: "Pizzería Los Hermanos", use: "cafe", role: "Pizzaiolo" },
      { id: "basilica-san-carlos", name: "Basílica María Auxiliadora y San Carlos", use: "temple", role: "Sacristan" },
      { id: "impa", name: "IMPA", use: "workshop", role: "Metalworker" },
    ],
    park: { id: "jardin-de-lellis", name: "Jardín Mario Jorge de Lellis" },
  },
  {
    id: "abasto",
    name: "Abasto & Corrientes",
    color: "coral",
    school: { id: "normal-7", name: "Escuela Normal Superior 07 José María Torres", role: "Teacher" },
    workplaces: [
      { id: "clinica-san-jeronimo", name: "Clínica San Jerónimo", use: "clinic", role: "Nurse" },
      { id: "bbva-corrientes", name: "BBVA", use: "office", role: "Bank clerk" },
      { id: "centro-cultural-macedonia", name: "Centro Cultural Macedonia", use: "office", role: "Stage manager" },
    ],
    park: { id: "patio-del-abasto", name: "Patio del Abasto" },
  },
  {
    id: "rivadavia",
    name: "Rivadavia & Parque Rivadavia",
    color: "blue",
    school: { id: "instituto-rawson", name: "Instituto Guillermo Rawson", role: "Teacher" },
    workplaces: [
      { id: "dia-market", name: "Dia Market", use: "market", role: "Cashier" },
      { id: "farmaplus", name: "FarmaPlus", use: "clinic", role: "Pharmacist" },
      { id: "kyrios", name: "Kyrios", use: "cafe", role: "Waiter" },
      { id: "distal-libros", name: "Distal Libros", use: "press", role: "Bookseller" },
    ],
    park: { id: "parque-rivadavia", name: "Parque Rivadavia" },
  },
];

const FIRST_ADULTS: readonly string[] = [
  "Lucía Ferraro", "Martín Gómez", "Valeria Russo", "Diego Fernández", "Camila Ríos",
  "Sebastián Pereyra", "Florencia Costa", "Nicolás Bianchi", "Agustina Acosta", "Matías Romano",
  "Julieta Benítez", "Gonzalo Sosa", "Carolina Kim", "Federico Medina", "Paula Herrera",
  "Hernán Castro", "Mariana Paz", "Ezequiel Ruiz", "Rocío Quispe", "Pablo Lombardi",
];

const SECOND_ADULTS: readonly string[] = [
  "Tomás Ferraro", "Natalia Gómez", "Andrés Russo", "Silvina Fernández", "Ramiro Ríos",
  "Victoria Pereyra", "Leandro Costa", "Daniela Bianchi", "Facundo Acosta", "Laura Romano",
  "Ignacio Benítez", "Melina Sosa", "Ariel Kim", "Soledad Medina", "Javier Herrera",
  "Gabriela Castro", "Mauro Paz", "Lorena Ruiz", "Walter Quispe", "Cecilia Lombardi",
];

const CHILDREN: readonly string[] = [
  "Mateo Ferraro", "Sofía Gómez", "Benjamín Russo", "Martina Fernández", "Joaquín Ríos",
  "Emma Pereyra", "Thiago Costa", "Catalina Bianchi", "Santino Acosta", "Mía Romano",
  "Bautista Benítez", "Delfina Sosa", "Lautaro Kim", "Olivia Medina", "Felipe Herrera",
  "Renata Castro", "Lisandro Paz", "Abril Ruiz", "Valentino Quispe", "Malena Lombardi",
];

const EXTRA_CHILDREN: readonly string[] = ["Juana Ferraro", "Bruno Gómez", "Isabella Russo", "Simón Fernández", "Lola Ríos"];

const TRAVEL_MODES: readonly string[] = ["Walk", "Bus", "Subway", "Walk", "Bus", "Bicycle"];
const MODE_CHANNEL: Record<string, string> = {
  Walk: "Barrio WhatsApp group",
  Bicycle: "Ecobici dock screen",
  Bus: "Colectivo stop sign",
  Subway: "Subte platform display",
};
const TRAITS: readonly string[] = ["Talkative", "Practical", "Curious", "Patient", "Sociable", "Night owl"];
const DEPARTURES: readonly string[] = ["07:40", "07:55", "08:10", "08:25", "08:40"];
const SECOND_DEPARTURES: readonly string[] = ["07:48", "08:03", "08:18", "08:33", "08:48"];
const CHILD_DEPARTURES: readonly string[] = ["07:35", "07:40", "07:45", "07:50", "07:55"];
const RETURNS: readonly string[] = ["17:30", "17:45", "18:00", "18:30", "19:00"];
const slug = (name: string): string => name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Almagro, Buenos Aires: 20 households in four real quarters, their mapped workplaces, schools and plazas. */
export function buenosAiresAlmagroSociety(): Society {
  const districts: Team[] = QUARTERS.map((q) => ({
    ...teamFields(q.id, q.name, null, q.color),
    groupType: "Circle",
    description: q.name + " in Almagro, Buenos Aires.",
    dynamics: "Neighbours share the block, the corner shops, the colectivo stops and the plaza.",
    mapSymbol: "district",
    localRoomServers: true,
    networks: [{
      id: "almagro-wire",
      name: "Almagro wire",
      provider: "moltnet",
      server: {
        mode: "managed",
        listen: { bind: "127.0.0.1", port: 18889 },
        auth: { mode: "open", public_read: false },
        store: { kind: "memory" },
        human_ingress: false,
        direct_messages: false,
      },
      rooms: [],
    }],
  }));

  const orgById = new Map<string, Team>();
  const homes: Team[] = [];
  const people: Person[] = [];
  const relations: Relation[] = [];
  let relIndex = 0;

  const ensureOrg = (q: QuarterSpec, site: Site, symbol: "office" | "school"): void => {
    if (orgById.has(site.id)) return;
    orgById.set(site.id, {
      ...teamFields(site.id, site.name, q.id, q.color),
      groupType: "Organization",
      description: site.name + " in " + q.name + ", Almagro.",
      dynamics: "Neighbours and staff meet here through the working day.",
      mapSymbol: symbol,
      ...(site.use ? { buildingUse: site.use } : {}),
      cityDistrict: q.id,
    });
  };

  for (let h = 0; h < 20; h++) {
    const q = QUARTERS[Math.floor(h / 5)]!;
    const homeId = "home-" + (h + 1);
    const surname = FIRST_ADULTS[h]!.split(" ").slice(1).join(" ");
    const homeName = "Casa " + surname;
    homes.push({
      ...teamFields(homeId, homeName, q.id, q.color),
      groupType: "Household",
      description: "A flat in a PH block or a casa chorizo on a deep lot in " + q.name + ".",
      dynamics: "Members share early mates, the school run and late dinners.",
    });

    const w1 = q.workplaces[h % q.workplaces.length]!;
    const w2 = q.workplaces[(h + 1) % q.workplaces.length]!;
    ensureOrg(q, w1, "office");
    ensureOrg(q, w2, "office");
    ensureOrg(q, q.school, "school");

    const ret = RETURNS[h % RETURNS.length]!;
    const mode1 = TRAVEL_MODES[h % TRAVEL_MODES.length]!;
    const mode2 = TRAVEL_MODES[(h + 1) % TRAVEL_MODES.length]!;
    const a1Name = FIRST_ADULTS[h]!, a2Name = SECOND_ADULTS[h]!, c1Name = CHILDREN[h]!;
    const a1Id = slug(a1Name), a2Id = slug(a2Name), c1Id = slug(c1Name);

    const adultTrips = (workId: string, mode: string, park: boolean, departure: string): Trip[] => {
      const channel = MODE_CHANNEL[mode] ?? "Barrio WhatsApp group";
      const list: Trip[] = [{ id: "out", from: homeId, to: workId, departure, mode, minutes: 15, channels: [channel] }];
      if (park) {
        list.push(
          { id: "lunch-out", from: workId, to: q.park.id, departure: "13:00", mode: "Walk", minutes: 10, channels: ["Barrio WhatsApp group"] },
          { id: "lunch-back", from: q.park.id, to: workId, departure: "13:45", mode: "Walk", minutes: 10, channels: ["Barrio WhatsApp group"] },
        );
      }
      list.push({ id: "back", from: workId, to: homeId, departure: ret, mode, minutes: 15, channels: [channel] });
      return list;
    };

    const makePerson = (
      id: string, name: string, role: string, householdRole: "adult" | "child", workId: string, trips: Trip[], traitOffset: number,
    ): Person => ({
      id, name, role, householdRole, teamIds: [homeId, workId],
      traits: [TRAITS[(h + traitOffset) % TRAITS.length]!],
      story: name + " lives in " + homeName + " in " + q.name + ", Almagro.",
      goal: "Get through the day and keep up with the neighbours.",
      instructions: "Work at " + (orgById.get(workId)?.name ?? workId) + " and return to " + homeName + ".",
      tools: [],
      trips,
    });

    const teaches = h % 4 === 3, secondWork = teaches ? q.school.id : w2.id;
    people.push(makePerson(a1Id, a1Name, w1.role, "adult", w1.id, adultTrips(w1.id, mode1, h % 2 === 0, DEPARTURES[h % 5]!), 0));
    people.push(makePerson(a2Id, a2Name, teaches ? q.school.role : w2.role, "adult", secondWork,
      adultTrips(secondWork, mode2, false, SECOND_DEPARTURES[h % 5]!), 1));
    relations.push({ id: "rel-" + relIndex++, from: a1Id, to: a2Id, type: "Is partnered with", note: "" });

    if (h % 4 === 3) continue;
    const childDep = CHILD_DEPARTURES[h % CHILD_DEPARTURES.length]!;
    const childTrips: Trip[] = [
      { id: "out", from: homeId, to: q.school.id, departure: childDep, mode: "Walk", minutes: 10, channels: ["Barrio WhatsApp group"] },
      { id: "back", from: q.school.id, to: homeId, departure: "12:20", mode: "Walk", minutes: 10, channels: ["Barrio WhatsApp group"] },
    ];
    people.push(makePerson(c1Id, c1Name, "Student", "child", q.school.id, childTrips, 2));
    relations.push(
      { id: "rel-" + relIndex++, from: a1Id, to: c1Id, type: "Cares for", note: "" },
      { id: "rel-" + relIndex++, from: a2Id, to: c1Id, type: "Cares for", note: "" },
    );
    if (h < EXTRA_CHILDREN.length && h % 2 === 1) {
      const c2Name = EXTRA_CHILDREN[h]!, c2Id = slug(c2Name);
      people.push(makePerson(c2Id, c2Name, "Student", "child", q.school.id, structuredClone(childTrips), 3));
      relations.push(
        { id: "rel-" + relIndex++, from: a1Id, to: c2Id, type: "Cares for", note: "" },
        { id: "rel-" + relIndex++, from: c1Id, to: c2Id, type: "Is family of", note: "" },
      );
    }
  }

  const orgs = [...orgById.values()];
  for (const district of districts) {
    const children = [...orgs, ...homes].filter((t) => t.parentId === district.id);
    if (district.networks?.[0]) {
      district.networks[0].rooms = children.map((g) => ({ id: g.id, members: [g.id], visibility: "private", write_policy: "members" }));
    }
  }

  const outdoorPlaces: OutdoorPlace[] = QUARTERS.map((q) => ({ id: q.park.id, name: q.park.name, kind: "park", district: q.id }));
  const transitLines = cityTransitLineSpecs("buenos-aires-almagro");
  return {
    id: "buenos-aires-almagro",
    name: "Almagro, Buenos Aires",
    description: people.length + " residents in 20 households across Plaza Almagro, Hipólito Yrigoyen, the Abasto and Avenida Rivadavia.",
    prompt: "# Almagro, Buenos Aires\n\nA porteño barrio of PH flats and casas chorizo between Avenida Corrientes and Avenida " +
      "Rivadavia: corner shops, cafés and pizzerías, colectivos on every avenue and the Subte A under Rivadavia.\n",
    projectType: "society",
    sceneRenderer: "city",
    worldLayout: "buenos-aires-almagro",
    behavior: "behavior/modern-city",
    population: "population/buenos-aires-almagro",
    liveWeather: { mode: "climate", preset: "buenos-aires" },
    liveSession: { publicTransport: { lines: transitLines } },
    polities: [{ id: "caba", name: "Ciudad Autónoma de Buenos Aires" }],
    districts: QUARTERS.map((q) => ({ id: q.id, name: q.name, polityId: "caba" })),
    teams: [...districts, ...orgs, ...homes],
    outdoorPlaces,
    people,
    relations,
  };
}
