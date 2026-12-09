// The twenty Amsterdam households and the people who live in them: given name, life stage, daily role, the place
// they spend the day at and how they get there. Addresses are street names a story can tell, never coordinates.

// A: working-age adult, C: child at school, S: student, E: elder.
export type Stage = "A" | "C" | "S" | "E";
// given name, life stage, role, daytime place, commute mode, trait, and an optional shift [start, end].
export type Resident = [given: string, stage: Stage, role: string, place: string, mode: string, trait: string, shift?: [string, string]];
export interface Household { id: string; surname: string; district: string; address: string; members: Resident[] }

const pupil = (given: string, school: string, mode: string, trait: string): Resident => [given, "C", "Pupil", school, mode, trait];

export const amsterdamHouseholds: readonly Household[] = [
  // De Wallen: Oudezijds Voorburgwal and the Zeedijk
  { id: "home-de-vries", surname: "de Vries", district: "de-wallen", address: "Oudezijds Voorburgwal 14", members: [
    ["Pieter", "A", "Window host", "raam-achterburgwal", "Walk", "Methodical", ["11:00", "02:30"]],
    ["Anneke", "A", "Nurse", "warmoesstraat-care", "Walk", "Patient", ["07:30", "16:30"]],
    pupil("Sem", "prinsengracht-school", "Bicycle", "Curious"),
  ] },
  { id: "home-bakker", surname: "Bakker", district: "de-wallen", address: "Zeedijk 22", members: [
    ["Marco", "A", "Café owner", "cafe-t-mandje", "Walk", "Sociable", ["15:00", "23:30"]],
    ["Fatima", "A", "Council clerk", "stadhuis", "Walk", "Observant"],
    ["Jesse", "A", "Barista", "cafe-t-mandje", "Walk", "Playful", ["15:30", "23:30"]],
    pupil("Yara", "prinsengracht-school", "Bus", "Inventive"),
  ] },
  { id: "home-jansen", surname: "Jansen", district: "de-wallen", address: "Oudezijds Voorburgwal 57", members: [
    ["Wim", "E", "Church volunteer", "oude-kerk", "Walk", "Patient"],
    ["Greet", "E", "Verger", "oude-kerk", "Walk", "Observant"],
  ] },
  { id: "home-chen", surname: "Chen", district: "de-wallen", address: "Zeedijk 81", members: [
    ["Li Wei", "A", "Window host", "raam-molensteeg", "Walk", "Curious", ["12:00", "02:30"]],
    ["Mei", "A", "Pharmacist", "plantage-clinic", "Tram", "Practical"],
    pupil("Daniel", "jordaan-school", "Bicycle", "Playful"),
  ] },
  // Centrum & Dam: the Singel and the Spuistraat
  { id: "home-visser", surname: "Visser", district: "centrum", address: "Singel 140", members: [
    ["Joost", "A", "Tram dispatcher", "gvb-dispatch", "Walk", "Methodical", ["06:30", "15:00"]],
    ["Ingrid", "A", "Archivist", "plantage-library", "Bus", "Observant"],
    pupil("Lotte", "prinsengracht-school", "Walk", "Sociable"),
    pupil("Bram", "prinsengracht-school", "Walk", "Inventive"),
  ] },
  { id: "home-osei", surname: "Osei", district: "centrum", address: "Spuistraat 210", members: [
    ["Kwame", "A", "Bus driver", "gvb-dispatch", "Walk", "Practical", ["06:00", "14:30"]],
    ["Abena", "A", "Market vendor", "kalverstraat-market", "Walk", "Sociable", ["07:00", "17:00"]],
    pupil("Kofi", "jordaan-school", "Bicycle", "Curious"),
  ] },
  { id: "home-smit", surname: "Smit", district: "centrum", address: "Singel 302", members: [
    ["Hendrik", "E", "Museum guide", "artis-hall", "Tram", "Curious"],
    ["Margriet", "E", "Choir volunteer", "oude-kerk", "Walk", "Sociable"],
  ] },
  { id: "home-rossi", surname: "Rossi", district: "centrum", address: "Spuistraat 58", members: [
    ["Giulia", "A", "Council clerk", "stadhuis", "Walk", "Methodical"],
    ["Luca", "A", "Musician", "keizersgracht-filmhuis", "Bicycle", "Inventive", ["13:00", "22:00"]],
    pupil("Sofia", "prinsengracht-school", "Walk", "Playful"),
    ["Elena", "E", "Market volunteer", "kalverstraat-market", "Walk", "Practical"],
  ] },
  // De Negen Straatjes: Herengracht, Keizersgracht and Prinsengracht
  { id: "home-van-dijk", surname: "van Dijk", district: "negen-straatjes", address: "Herengracht 168", members: [
    ["Maarten", "A", "Bank clerk", "herengracht-bank", "Walk", "Methodical"],
    ["Sanne", "A", "Teacher", "prinsengracht-school", "Walk", "Patient", ["07:45", "16:30"]],
    pupil("Femke", "prinsengracht-school", "Walk", "Observant"),
    pupil("Thijs", "prinsengracht-school", "Walk", "Playful"),
  ] },
  { id: "home-mulder", surname: "Mulder", district: "negen-straatjes", address: "Keizersgracht 324", members: [
    ["Ruud", "A", "Projectionist", "keizersgracht-filmhuis", "Walk", "Observant", ["12:00", "23:00"]],
    ["Esther", "A", "Teller", "herengracht-bank", "Walk", "Practical"],
    ["Noor", "S", "University student", "plantage-library", "Bicycle", "Curious"],
  ] },
  { id: "home-kaya", surname: "Kaya", district: "negen-straatjes", address: "Prinsengracht 412", members: [
    ["Emre", "A", "Baker", "reestraat-bakery", "Walk", "Practical", ["05:00", "13:30"]],
    ["Selin", "A", "Nurse", "plantage-clinic", "Bicycle", "Patient"],
    pupil("Deniz", "prinsengracht-school", "Walk", "Sociable"),
  ] },
  { id: "home-de-graaf", surname: "de Graaf", district: "negen-straatjes", address: "Keizersgracht 572", members: [
    ["Johanna", "E", "Library volunteer", "plantage-library", "Bus", "Methodical"],
    ["Cornelis", "E", "Filmhuis volunteer", "keizersgracht-filmhuis", "Walk", "Sociable", ["13:00", "17:00"]],
  ] },
  // Jordaan: Brouwersgracht, Egelantiersgracht and Bloemstraat
  { id: "home-hoekstra", surname: "Hoekstra", district: "jordaan", address: "Brouwersgracht 66", members: [
    ["Daan", "A", "Bike mechanic", "brouwersgracht-fietsen", "Walk", "Inventive"],
    ["Lieke", "A", "Teacher", "jordaan-school", "Walk", "Patient", ["07:45", "16:30"]],
    pupil("Jip", "jordaan-school", "Walk", "Curious"),
    ["Kees", "E", "Cooperative volunteer", "noordermarkt", "Walk", "Sociable"],
  ] },
  { id: "home-van-leeuwen", surname: "van Leeuwen", district: "jordaan", address: "Egelantiersgracht 31", members: [
    ["Bas", "A", "Market vendor", "noordermarkt", "Walk", "Sociable", ["07:00", "17:00"]],
    ["Marloes", "A", "Printer", "zeedijk-press", "Bicycle", "Methodical"],
    pupil("Tess", "jordaan-school", "Walk", "Inventive"),
    pupil("Ruben", "jordaan-school", "Walk", "Playful"),
  ] },
  { id: "home-santos", surname: "Santos", district: "jordaan", address: "Bloemstraat 45", members: [
    ["Rafael", "A", "Bike mechanic", "brouwersgracht-fietsen", "Walk", "Practical"],
    ["Ana", "A", "Pastry cook", "reestraat-bakery", "Bicycle", "Inventive", ["06:00", "14:00"]],
    ["Mateus", "S", "University student", "plantage-library", "Bus", "Curious"],
  ] },
  { id: "home-brouwer", surname: "Brouwer", district: "jordaan", address: "Bloemstraat 112", members: [
    ["Aaltje", "E", "Cooperative volunteer", "noordermarkt", "Walk", "Observant"],
    ["Gerrit", "E", "Frame builder", "brouwersgracht-fietsen", "Walk", "Methodical"],
  ] },
  // Plantage: the Plantage Middenlaan and the Entrepotdok
  { id: "home-cohen", surname: "Cohen", district: "plantage", address: "Plantage Middenlaan 24", members: [
    ["David", "A", "Archivist", "plantage-library", "Walk", "Methodical"],
    ["Miriam", "A", "Doctor", "plantage-clinic", "Walk", "Patient"],
    pupil("Eli", "prinsengracht-school", "Bus", "Curious"),
  ] },
  { id: "home-suarez", surname: "Suárez", district: "plantage", address: "Entrepotdok 52", members: [
    ["Lucía", "A", "Curator", "artis-hall", "Walk", "Observant", ["09:00", "18:00"]],
    ["Tomás", "A", "Tram driver", "gvb-dispatch", "Tram", "Practical", ["06:30", "15:00"]],
    pupil("Inés", "jordaan-school", "Bus", "Sociable"),
  ] },
  { id: "home-dekker", surname: "Dekker", district: "plantage", address: "Entrepotdok 88", members: [
    ["Koen", "A", "Exhibit technician", "artis-hall", "Walk", "Inventive"],
    ["Roos", "A", "Doctor", "warmoesstraat-care", "Bicycle", "Patient"],
    pupil("Fenna", "jordaan-school", "Bus", "Observant"),
  ] },
  { id: "home-nakamura", surname: "Nakamura", district: "plantage", address: "Plantage Middenlaan 61", members: [
    ["Haruto", "A", "Loan officer", "herengracht-bank", "Tram", "Methodical"],
    ["Yuki", "A", "Librarian", "plantage-library", "Walk", "Curious"],
    pupil("Ren", "prinsengracht-school", "Bus", "Playful"),
    ["Aiko", "E", "Gallery volunteer", "artis-hall", "Walk", "Patient"],
  ] },
];

// Who is family across households: grandparents, siblings and cousins in other districts.
export const extendedFamilies: readonly [string, string, string][] = [
  ["home-jansen", "home-de-vries", "Greet and Wim are Anneke's parents; Sunday dinner alternates between their houses."],
  ["home-smit", "home-visser", "Hendrik and Margriet are Ingrid's parents and collect Lotte and Bram on Wednesdays."],
  ["home-de-graaf", "home-van-dijk", "Johanna de Graaf is Maarten van Dijk's aunt."],
  ["home-brouwer", "home-van-leeuwen", "Aaltje and Gerrit are Bas van Leeuwen's grandparents."],
  ["home-santos", "home-kaya", "Ana Santos and Selin Kaya are cousins by marriage."],
  ["home-cohen", "home-dekker", "Miriam Cohen and Roos Dekker are sisters."],
];

// What a resident likes to do and wants to do this week, by trait.
export const interests: Readonly<Record<string, [hobby: string, goal: string]>> = {
  Methodical: ["cataloguing old canal maps", "sort the box of photographs from the 1953 flood"],
  Patient: ["tending window-box geraniums", "teach a neighbor to knit a winter scarf"],
  Curious: ["reading the history plaques on canal houses", "find out who built the oldest house on the street"],
  Sociable: ["organizing the street's King's Day stall", "gather neighbors for a borrel by the canal"],
  Observant: ["keeping a diary of the canal's herons", "compare this week's rain with a neighbor's notes"],
  Practical: ["fixing neighbors' bicycle lights", "repair the bench outside the front door"],
  Inventive: ["building a cargo-bike trailer", "finish a lantern for the evening light walk"],
  Playful: ["playing table football", "win the next round of the street's quiz night"],
};
