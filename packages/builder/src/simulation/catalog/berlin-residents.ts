// Twenty Berlin households and the sixty people who live in them: given name, life stage, daily role, the place
// they spend the day at and how they get there. Addresses are street names a story can tell, never coordinates.

// A: working-age adult, C: child at school, S: student, E: elder.
export type Stage = "A" | "C" | "S" | "E";
// given name, life stage, role, daytime place, commute mode, trait, optional shift [start, end], and optional travel trait.
export type Resident = [
  given: string, stage: Stage, role: string, place: string, mode: string, trait: string,
  shift?: [string, string] | undefined, travelTrait?: string | undefined,
];
export interface Household { id: string; surname: string; district: string; address: string; members: Resident[] }

const pupil = (given: string, school: string, mode: string, trait: string, travelTrait?: string): Resident =>
  [given, "C", "Pupil", school, mode, trait, undefined, travelTrait];

export const berlinHouseholds: readonly Household[] = [
  // Regierungsviertel & Hauptbahnhof: Invalidenstraße, Luisenstraße and Schumannstraße
  { id: "home-becker", surname: "Becker", district: "regierungsviertel", address: "Invalidenstraße 15", members: [
    ["Stefan", "A", "Station dispatcher", "hauptbahnhof", "Walk", "Methodical", ["06:30", "15:00"], "Transit commuter"],
    ["Katrin", "A", "Council clerk", "rotes-rathaus", "Tram", "Patient", ["07:30", "16:30"], "Transit commuter"],
    pupil("Jonas", "torstrasse-schule", "Tram", "Curious", "Never drives"),
  ] },
  { id: "home-hoffmann", surname: "Hoffmann", district: "regierungsviertel", address: "Luisenstraße 9", members: [
    ["Lukas", "A", "Parliamentary clerk", "reichstag", "Walk", "Observant", undefined, "Prefers walking"],
    ["Hannah", "A", "Nurse", "charite-mitte", "Walk", "Practical", ["07:30", "16:30"], "Never drives"],
    pupil("Mia", "torstrasse-schule", "Tram", "Inventive", "Never drives"),
  ] },
  { id: "home-yilmaz", surname: "Yilmaz", district: "regierungsviertel", address: "Schumannstraße 13", members: [
    ["Kemal", "A", "Rail coordinator", "hauptbahnhof", "Walk", "Practical", ["06:00", "14:30"], "Transit commuter"],
    ["Aylin", "A", "Archivist", "staatsbibliothek", "Bus", "Methodical", undefined, "Transit commuter"],
    ["Emre", "S", "University student", "staatsbibliothek", "Bicycle", "Curious", undefined, "Bike lover"],
  ] },
  // Dorotheenstadt & Unter den Linden: Dorotheenstraße, Unter den Linden and Neustädtische Kirchstraße
  { id: "home-richter", surname: "Richter", district: "dorotheenstadt", address: "Dorotheenstraße 7", members: [
    ["Tobias", "A", "Librarian", "staatsbibliothek", "Walk", "Curious", undefined, "Never drives"],
    ["Sabine", "A", "Exhibition curator", "akademie-der-kuenste", "Walk", "Observant", undefined, "Prefers walking"],
    pupil("Clara", "torstrasse-schule", "Bicycle", "Playful", "Bike lover"),
  ] },
  { id: "home-klein", surname: "Klein", district: "dorotheenstadt", address: "Unter den Linden 11", members: [
    ["Martin", "A", "Bookseller", "friedrichstrasse-buchhandlung", "Walk", "Methodical", undefined, "Never drives"],
    ["Julia", "A", "Tower host", "fernsehturm", "Tram", "Sociable", ["07:40", "16:40"], "Transit commuter"],
    pupil("Paul", "torstrasse-schule", "Bus", "Curious", "Never drives"),
  ] },
  { id: "home-nguyen", surname: "Nguyen", district: "dorotheenstadt", address: "Neustädtische Kirchstraße 1", members: [
    ["Minh", "A", "Printer", "friedrichstrasse-buchhandlung", "Walk", "Practical"],
    ["Linh", "A", "Visitor guide", "brandenburger-tor", "Walk", "Sociable", undefined, "Never drives"],
    ["Anton", "S", "Art student", "akademie-der-kuenste", "Walk", "Inventive", undefined, "Bike lover"],
  ] },
  // Friedrichstadt & Gendarmenmarkt: Charlottenstraße, Markgrafenstraße and Französische Straße
  { id: "home-wagner", surname: "Wagner", district: "friedrichstadt", address: "Charlottenstraße 23", members: [
    ["Philipp", "A", "Stage technician", "konzerthaus", "Walk", "Inventive", ["13:00", "22:00"], "Never drives"],
    ["Laura", "A", "Rail analyst", "hauptbahnhof", "Tram", "Methodical", ["07:35", "16:30"], "Transit commuter"],
    pupil("Lena", "torstrasse-schule", "Tram", "Observant", "Transit commuter"),
  ] },
  { id: "home-schulz", surname: "Schulz", district: "friedrichstadt", address: "Taubenstraße 3", members: [
    ["Andreas", "A", "Loan officer", "charlottenstrasse-bank", "Walk", "Practical"],
    ["Claudia", "A", "Barista", "franzoesische-cafe", "Walk", "Sociable", ["07:30", "16:30"], "Never drives"],
    pupil("Ben", "torstrasse-schule", "Bicycle", "Playful", "Bike lover"),
  ] },
  { id: "home-ozdemir", surname: "Özdemir", district: "friedrichstadt", address: "Französische Straße 19", members: [
    ["Deniz", "A", "Cafe manager", "franzoesische-cafe", "Walk", "Sociable", ["14:00", "23:00"]],
    ["Sarah", "A", "Cellist", "konzerthaus", "Walk", "Patient", ["13:30", "22:30"], "Never drives"],
    ["Leyla", "S", "Music student", "konzerthaus", "Walk", "Curious"],
  ] },
  // Alt-Cölln & Museumsinsel: Fischerinsel, Am Kupfergraben and Breite Straße
  { id: "home-krause", surname: "Krause", district: "museumsinsel", address: "Brüderstraße 4", members: [
    ["Jan", "A", "Museum conservator", "altes-museum", "Walk", "Methodical", undefined, "Prefers walking"],
    ["Melanie", "A", "Parliamentary clerk", "reichstag", "Bus", "Observant", ["07:45", "16:45"], "Transit commuter"],
    pupil("Tim", "torstrasse-schule", "Tram", "Playful", "Never drives"),
  ] },
  { id: "home-neumann", surname: "Neumann", district: "museumsinsel", address: "Am Kupfergraben 1", members: [
    ["Oliver", "A", "Organist", "berliner-dom", "Walk", "Patient"],
    ["Petra", "A", "Gallery educator", "altes-museum", "Walk", "Curious"],
    ["Felix", "S", "History student", "staatsbibliothek", "Walk", "Observant", undefined, "Bike lover"],
  ] },
  { id: "home-kowalski", surname: "Kowalski", district: "museumsinsel", address: "Breite Straße 3", members: [
    ["Marek", "A", "Sphere cafe host", "fernsehturm", "Walk", "Sociable", ["09:00", "17:30"]],
    ["Anna", "A", "Cathedral verger", "berliner-dom", "Walk", "Patient"],
    pupil("Maja", "torstrasse-schule", "Bus", "Inventive", "Transit commuter"),
  ] },
  // Alt-Berlin & Alexanderplatz: Rathausstraße, Spandauer Straße, Poststraße and Karl-Liebknecht-Straße
  { id: "home-fischer", surname: "Fischer", district: "alt-berlin", address: "Rathausstraße 3", members: [
    ["Christian", "A", "Policy advisor", "reichstag", "Tram", "Methodical", ["07:30", "16:30"], "Transit commuter"],
    ["Birgit", "A", "Bank clerk", "charlottenstrasse-bank", "Tram", "Patient", ["07:45", "16:45"], "Transit commuter"],
    pupil("Max", "torstrasse-schule", "Tram", "Curious", "Never drives"),
  ] },
  { id: "home-weber", surname: "Weber", district: "alt-berlin", address: "Poststraße 1", members: [
    ["Thomas", "A", "Doctor", "charite-mitte", "Tram", "Practical", ["07:20", "16:30"], "Transit commuter"],
    ["Nina", "A", "Museum guide", "nikolaikirche", "Walk", "Curious"],
    pupil("Marie", "torstrasse-schule", "Tram", "Sociable", "Transit commuter"),
  ] },
  { id: "home-meier", surname: "Meier", district: "alt-berlin", address: "Poststraße 9", members: [
    ["Helmut", "E", "Church volunteer", "marienkirche", "Walk", "Patient", undefined, "Never drives"],
    ["Ursula", "E", "Choir volunteer", "nikolaikirche", "Walk", "Sociable", undefined, "Never drives"],
  ] },
  { id: "home-schaefer", surname: "Schäfer", district: "alt-berlin", address: "Karl-Liebknecht-Straße 7", members: [
    ["Markus", "A", "Tram driver", "hauptbahnhof", "Tram", "Practical", ["06:30", "15:00"], "Transit commuter"],
    ["Anja", "A", "Teacher", "torstrasse-schule", "Tram", "Patient", ["07:45", "16:30"], "Transit commuter"],
    pupil("Lea", "torstrasse-schule", "Tram", "Observant", "Never drives"),
    ["Emma", "E", "Exhibition volunteer", "altes-museum", "Walk", "Curious"],
  ] },
  // Spandauer Vorstadt & Scheunenviertel: Oranienburger Straße, Auguststraße, Linienstraße and Sophienstraße
  { id: "home-mueller", surname: "Müller", district: "spandauer-vorstadt", address: "Oranienburger Straße 13", members: [
    ["Sebastian", "A", "Späti owner", "oranienburger-spaeti", "Walk", "Sociable", ["15:00", "23:30"]],
    ["Katharina", "A", "Station planner", "hauptbahnhof", "Tram", "Inventive", ["07:35", "16:30"], "Transit commuter"],
    pupil("Moritz", "torstrasse-schule", "Walk", "Playful"),
    ["Sophie", "E", "Bakery regular", "linienstrasse-baeckerei", "Walk", "Observant"],
  ] },
  { id: "home-schmidt", surname: "Schmidt", district: "spandauer-vorstadt", address: "Auguststraße 7", members: [
    ["Florian", "A", "Curator", "auguststrasse-galerie", "Walk", "Curious", undefined, "Bike lover"],
    ["Franziska", "A", "Teacher", "torstrasse-schule", "Walk", "Patient", ["07:45", "16:30"]],
    pupil("Elias", "torstrasse-schule", "Walk", "Inventive"),
  ] },
  { id: "home-hartmann", surname: "Hartmann", district: "spandauer-vorstadt", address: "Linienstraße 9", members: [
    ["Daniel", "A", "Baker", "linienstrasse-baeckerei", "Walk", "Practical", ["05:30", "14:00"], "Bike lover"],
    ["Lisa", "A", "City archivist", "rotes-rathaus", "Tram", "Sociable", ["07:30", "16:15"], "Transit commuter"],
    pupil("Noah", "torstrasse-schule", "Walk", "Curious"),
  ] },
  { id: "home-braun", surname: "Braun", district: "spandauer-vorstadt", address: "Sophienstraße 3", members: [
    ["Wolfgang", "E", "Library volunteer", "staatsbibliothek", "Bus", "Methodical", undefined, "Never drives"],
    ["Ingrid", "E", "Gate volunteer", "brandenburger-tor", "Bus", "Observant", ["07:45", "12:30"], "Transit commuter"],
  ] },
];

// Who is family across households: grandparents, siblings and cousins in other districts.
export const extendedFamilies: readonly [string, string, string][] = [
  ["home-meier", "home-fischer", "Helmut and Ursula are Birgit Fischer's parents; Sunday coffee alternates between Poststraße and Rathausstraße."],
  ["home-braun", "home-hartmann", "Wolfgang and Ingrid Braun are Lisa Hartmann's parents and meet Noah after school."],
  ["home-becker", "home-richter", "Katrin Becker and Tobias Richter are siblings."],
  ["home-wagner", "home-krause", "Laura Wagner and Melanie Krause are cousins."],
  ["home-yilmaz", "home-ozdemir", "Kemal Yilmaz and Deniz Özdemir are brothers-in-law."],
  ["home-klein", "home-schmidt", "Julia Klein and Franziska Schmidt studied together and share weekend childcare."],
];

// What a resident likes to do and wants to do this week, by trait.
export const interests: Readonly<Record<string, [hobby: string, goal: string]>> = {
  Methodical: ["cataloguing historic Mitte street maps", "sort the folder of archival tram timetables"],
  Patient: ["tending balcony geraniums above the Hinterhof", "teach a neighbor to mend a winter coat"],
  Curious: ["reading memorial plaques along Unter den Linden", "trace the history of the oldest courtyard on the block"],
  Sociable: ["organizing the courtyard Kiez table", "gather neighbors for a late afternoon coffee by the Spree"],
  Observant: ["keeping notes on the swifts nesting near the Spree", "compare this week's rain with a neighbor's log"],
  Practical: ["tuning neighbors' bicycle dynamos", "fix the loose bench slat in the courtyard"],
  Inventive: ["building a folding cargo crate for a commuter bike", "paint a lantern for the evening courtyard walk"],
  Playful: ["playing table tennis in Monbijoupark", "win the Friday quiz night on Oranienburger Straße"],
};
