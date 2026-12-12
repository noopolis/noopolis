// Palacio Raggio, Avenida Rivadavia 4498, Almagro (OpenStreetMap way 549052673, 7 levels): the residents of the
// lockdown rumor experiment. The ground floor holds the shops, the encargado's flat and the shared courtyard; floors 1
// to 6 hold 36 flats on two stair cores, A on the Rivadavia front (flats A to C) and B on the Yrigoyen front (D to F).
// The households are invented and fixed for every run: only the schedules are drawn per seed. Mara and Julián, the
// Covid couple scene, live in 3° A.

/** A stair core, or the ground floor, which uses no stair. */
export type RumorCore = "a" | "b" | "pb";

export interface RumorResident {
  /** Stable id, `<floor><flat>-<n>` ("3a-1") or `pb-<n>`. */
  readonly id: string;
  readonly name: string;
  /** The flat, "3A", or "PB" for the encargado's. */
  readonly flat: string;
  readonly floor: number;
  readonly core: RumorCore;
  readonly child: boolean;
  /** One member per chat flat reads the building group. */
  readonly chat: boolean;
  readonly smoker: boolean;
  /** Sweeps the stairs and the courtyard every morning. */
  readonly encargado: boolean;
}

export interface RumorFlat {
  readonly flat: string;
  readonly floor: number;
  readonly core: RumorCore;
  readonly dog: boolean;
  /** Indices into the resident list. */
  readonly members: readonly number[];
}

export interface RumorBuilding {
  readonly name: string;
  readonly address: string;
  readonly residents: readonly RumorResident[];
  readonly flats: readonly RumorFlat[];
}

const LETTERS = ["A", "B", "C", "D", "E", "F"] as const;
// Household sizes per floor, flats A to F: 1 a single adult, 2 a couple, 3 and 4 a couple with children.
const SIZES: readonly (readonly number[])[] = [
  [2, 1, 3, 2, 1, 2], [1, 2, 2, 4, 1, 2], [2, 1, 2, 2, 3, 1],
  [2, 1, 2, 1, 2, 2], [1, 3, 2, 2, 1, 4], [2, 1, 2, 1, 2, 1],
];
const DOGS = new Set(["1B", "2D", "3E", "4C", "5A", "5F", "6B", "6E"]);
const SMOKERS = new Set(["1A", "2B", "2F", "3C", "4E", "5D", "6A", "6F"]);
// The 12 flats with nobody in the building group.
const OFF_CHAT = new Set(["1C", "1E", "2A", "2E", "3B", "3F", "4D", "4F", "5C", "5E", "6C", "6D"]);
const SURNAMES = [
  "Álvarez", "Benítez", "Cabrera", "Domínguez", "Escobar", "Ferrari", "Giménez", "Heredia", "Iglesias",
  "Juárez", "Ledesma", "Molina", "Navarro", "Ortiz", "Peralta", "Quiroga", "Rinaldi", "Suárez",
  "Toledo", "Urquiza", "Vega", "Zanetti", "Aguirre", "Bustos", "Correa", "Díaz", "Esposito",
  "Funes", "Godoy", "Ibarra", "Luna", "Maidana", "Nuñez", "Olmedo", "Paz",
];
const FIRST = [
  "Elsa", "Rosa", "Héctor", "Norma", "Carlos", "Susana", "Jorge", "Alicia", "Raúl", "Beatriz", "Daniel",
  "Silvia", "Ricardo", "Marta", "Eduardo", "Graciela", "Alberto", "Liliana", "Miguel", "Estela", "Osvaldo",
  "Mónica", "Gustavo", "Claudia", "Fernando", "Patricia", "Sergio", "Adriana", "Pablo", "Verónica", "Diego",
  "Andrea", "Lucas", "Carolina", "Martín", "Florencia", "Nicolás", "Agustina", "Matías", "Julieta",
  "Federico", "Paula", "Ezequiel", "Romina", "Leandro", "Natalia", "Hernán", "Gabriela", "Facundo",
  "Lorena", "Tomás", "Valeria", "Ignacio", "Soledad", "Gonzalo", "Mariana",
];
const KIDS = ["Mateo", "Sofía", "Benjamín", "Martina", "Joaquín", "Emma", "Thiago", "Catalina", "Bautista", "Mía"];

/** The fixed building: 68 residents in 36 flats plus the encargado's. */
export function raggioBuilding(): RumorBuilding {
  const residents: RumorResident[] = [];
  const flats: RumorFlat[] = [];
  let first = 0, kid = 0, surname = 0;
  const add = (resident: RumorResident): number => residents.push(resident) - 1;
  SIZES.forEach((sizes, f) => sizes.forEach((size, slot) => {
    const floor = f + 1, letter = LETTERS[slot] ?? "A", flat = `${floor}${letter}`;
    const core: RumorCore = slot < 3 ? "a" : "b", key = flat.toLowerCase();
    const family = flat === "3A" ? "" : SURNAMES[surname++ % SURNAMES.length] ?? "";
    const chatFlat = !OFF_CHAT.has(flat), smokes = SMOKERS.has(flat);
    const members: number[] = [];
    for (let n = 0; n < size; n++) {
      const child = n >= 2;
      const given = flat === "3A" ? (n === 0 ? "Mara" : "Julián")
        : child ? KIDS[kid++ % KIDS.length] ?? "" : FIRST[first++ % FIRST.length] ?? "";
      members.push(add({
        id: `${key}-${n + 1}`, name: family ? `${given} ${family}` : given, flat, floor, core, child,
        chat: chatFlat && n === 0, smoker: smokes && n === 0, encargado: false,
      }));
    }
    flats.push({ flat, floor, core, dog: DOGS.has(flat), members });
  }));
  const pb = [
    add({ id: "pb-1", name: "Rubén Ojeda", flat: "PB", floor: 0, core: "pb", child: false, chat: true, smoker: true, encargado: true }),
    add({ id: "pb-2", name: "Nélida Ojeda", flat: "PB", floor: 0, core: "pb", child: false, chat: false, smoker: false, encargado: false }),
  ];
  flats.push({ flat: "PB", floor: 0, core: "pb", dog: false, members: pb });
  return { name: "Palacio Raggio", address: "Avenida Rivadavia 4498, Almagro, Buenos Aires", residents, flats };
}

/** The residents who start the rumor: the first adults of 4° A and 4° B and of 5° A, all on stair A. */
export const RUMOR_PLANT: readonly string[] = ["4a-1", "4b-1", "5a-1"];
