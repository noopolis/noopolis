// The twenty Paris households and the people who live in them: given name, life stage, daily role, the place
// they spend the day at and how they get there. Addresses are street names a story can tell, never coordinates.

// A: working-age adult, C: child at school, S: student, E: elder.
export type Stage = "A" | "C" | "S" | "E";
// given name, life stage, role, daytime place, commute mode, trait, and an optional shift [start, end].
export type Resident = [given: string, stage: Stage, role: string, place: string, mode: string, trait: string, shift?: [string, string]];
export interface Household { id: string; surname: string; district: string; address: string; members: Resident[] }

const pupil = (given: string, school: string, mode: string, trait: string): Resident => [given, "C", "Pupil", school, mode, trait];

export const parisHouseholds: readonly Household[] = [
  // Ile de la Cite: Rue Chanoinesse, Quai de l'Horloge, Rue de la Cite and Place Dauphine
  { id: "home-moreau", surname: "Moreau", district: "ile-de-la-cite", address: "Rue Chanoinesse 14", members: [
    ["Claire", "A", "Nurse", "hotel-dieu", "Walk", "Patient", ["07:30", "16:30"]],
    ["Julien", "A", "Bookseller", "shakespeare-and-company", "Walk", "Curious"],
    pupil("Camille", "ecole-francs-bourgeois", "Bus", "Observant"),
  ] },
  { id: "home-lefevre", surname: "Lefevre", district: "ile-de-la-cite", address: "Quai de l'Horloge 27", members: [
    ["Thomas", "A", "Council clerk", "hotel-de-ville", "Walk", "Methodical"],
    ["Nadia", "A", "Archivist", "bibliotheque-historique", "Bus", "Observant"],
    pupil("Lucas", "ecole-francs-bourgeois", "Walk", "Playful"),
    pupil("Ines", "lycee-henri-iv", "Bus", "Curious"),
  ] },
  { id: "home-girard", surname: "Girard", district: "ile-de-la-cite", address: "Rue de la Cite 8", members: [
    ["Henri", "E", "Church volunteer", "notre-dame", "Walk", "Patient"],
    ["Colette", "E", "Verger", "notre-dame", "Walk", "Methodical"],
  ] },
  { id: "home-nguyen", surname: "Nguyen", district: "ile-de-la-cite", address: "Place Dauphine 19", members: [
    ["Minh", "A", "Doctor", "hotel-dieu", "Walk", "Practical"],
    ["Sophie", "A", "Curator", "palais-du-louvre", "Walk", "Observant", ["09:00", "18:00"]],
    pupil("Leo", "ecole-francs-bourgeois", "Bicycle", "Inventive"),
  ] },
  // Louvre & Les Halles: Rue de Rivoli, Rue Montorgueil, Rue Saint-Honore and Rue du Jour
  { id: "home-laurent", surname: "Laurent", district: "louvre-halles", address: "Rue de Rivoli 112", members: [
    ["Antoine", "A", "Museum guide", "palais-du-louvre", "Walk", "Curious", ["09:00", "18:00"]],
    ["Margaux", "A", "Council clerk", "hotel-de-ville", "Walk", "Methodical"],
    pupil("Chloe", "ecole-francs-bourgeois", "Bus", "Sociable"),
    ["Simone", "E", "Choir volunteer", "saint-eustache", "Walk", "Patient"],
  ] },
  { id: "home-diallo", surname: "Diallo", district: "louvre-halles", address: "Rue Montorgueil 34", members: [
    ["Moussa", "A", "Baker", "boulangerie-montorgueil", "Walk", "Practical", ["05:00", "13:30"]],
    ["Awa", "A", "Bank clerk", "banque-de-france", "Bus", "Methodical"],
    pupil("Yanis", "ecole-francs-bourgeois", "Bus", "Playful"),
  ] },
  { id: "home-fontaine", surname: "Fontaine", district: "louvre-halles", address: "Rue Saint-Honore 88", members: [
    ["Paul", "E", "Organist", "saint-eustache", "Walk", "Inventive"],
    ["Genevieve", "E", "Market volunteer", "marche-enfants-rouges", "Bus", "Sociable"],
  ] },
  { id: "home-bouchard", surname: "Bouchard", district: "louvre-halles", address: "Rue du Jour 15", members: [
    ["Bastien", "A", "Pastry cook", "boulangerie-montorgueil", "Walk", "Inventive", ["06:00", "14:30"]],
    ["Helene", "A", "Printer", "shakespeare-and-company", "Bicycle", "Methodical"],
    ["Gabriel", "S", "University student", "bibliotheque-historique", "Bus", "Curious"],
  ] },
  // Le Marais: Rue des Francs-Bourgeois, Rue de Bretagne, Rue de Turenne and Rue des Archives
  { id: "home-mercier", surname: "Mercier", district: "marais", address: "Rue des Francs-Bourgeois 28", members: [
    ["Lucie", "A", "Teacher", "ecole-francs-bourgeois", "Walk", "Patient", ["07:45", "16:30"]],
    ["Olivier", "A", "Exhibit technician", "centre-pompidou", "Walk", "Inventive", ["10:00", "18:30"]],
    pupil("Manon", "ecole-francs-bourgeois", "Walk", "Curious"),
    pupil("Hugo", "ecole-francs-bourgeois", "Walk", "Playful"),
  ] },
  { id: "home-benali", surname: "Benali", district: "marais", address: "Rue de Bretagne 41", members: [
    ["Karim", "A", "Market vendor", "marche-enfants-rouges", "Walk", "Sociable", ["07:30", "17:00"]],
    ["Samira", "A", "Doctor", "hotel-dieu", "Bus", "Patient"],
    pupil("Lina", "ecole-francs-bourgeois", "Walk", "Observant"),
  ] },
  { id: "home-haddad", surname: "Haddad", district: "marais", address: "Rue de Turenne 62", members: [
    ["Youssef", "A", "Florist", "marche-enfants-rouges", "Walk", "Practical", ["07:00", "16:30"]],
    ["Leila", "A", "Curator", "centre-pompidou", "Walk", "Observant", ["10:00", "18:30"]],
    ["Amine", "S", "University student", "bibliotheque-historique", "Bicycle", "Curious"],
  ] },
  { id: "home-blanchard", surname: "Blanchard", district: "marais", address: "Rue des Archives 55", members: [
    ["Jacques", "E", "Gallery volunteer", "centre-pompidou", "Walk", "Curious"],
    ["Madeleine", "E", "School volunteer", "ecole-francs-bourgeois", "Walk", "Patient"],
  ] },
  // Quartier Latin & Saint-Germain: Boulevard Saint-Germain, Rue Saint-Jacques, Rue de Buci and Rue Mouffetard
  { id: "home-chevalier", surname: "Chevalier", district: "quartier-latin", address: "Boulevard Saint-Germain 136", members: [
    ["Nicolas", "A", "Waiter", "cafe-de-flore", "Walk", "Sociable", ["11:00", "21:00"]],
    ["Celine", "A", "Teacher", "lycee-henri-iv", "Walk", "Methodical", ["07:45", "16:30"]],
    pupil("Arthur", "lycee-henri-iv", "Walk", "Curious"),
    pupil("Emma", "ecole-francs-bourgeois", "Bus", "Playful"),
  ] },
  { id: "home-rousseau", surname: "Rousseau", district: "quartier-latin", address: "Rue Saint-Jacques 74", members: [
    ["Etienne", "A", "Librarian", "bibliotheque-historique", "Walk", "Methodical"],
    ["Isabelle", "A", "Loan officer", "banque-de-france", "Bus", "Practical"],
    pupil("Maelle", "lycee-henri-iv", "Walk", "Observant"),
    ["Jeanne", "E", "Library volunteer", "bibliotheque-historique", "Walk", "Patient"],
  ] },
  { id: "home-kim", surname: "Kim", district: "quartier-latin", address: "Rue de Buci 18", members: [
    ["Jiwon", "A", "Barista", "cafe-de-flore", "Walk", "Playful", ["07:30", "16:30"]],
    ["Marc", "A", "Bookseller", "shakespeare-and-company", "Walk", "Curious"],
    ["Sora", "S", "University student", "bibliotheque-historique", "Walk", "Inventive"],
  ] },
  { id: "home-delacroix", surname: "Delacroix", district: "quartier-latin", address: "Rue Mouffetard 49", members: [
    ["Bernard", "E", "Bookbinder", "shakespeare-and-company", "Walk", "Methodical"],
    ["Suzanne", "E", "Church volunteer", "notre-dame", "Bus", "Sociable"],
  ] },
  // Bastille & Gare de Lyon: Rue Saint-Antoine, Rue de Lyon, Rue de Charenton and Boulevard Henri IV
  { id: "home-bernard", surname: "Bernard", district: "bastille-lyon", address: "Rue Saint-Antoine 94", members: [
    ["Mathieu", "A", "Bus dispatcher", "ratp-dispatch", "Walk", "Methodical", ["06:30", "15:00"]],
    ["Julie", "A", "Teller", "banque-de-france", "Walk", "Practical"],
    pupil("Theo", "lycee-henri-iv", "Bus", "Inventive"),
  ] },
  { id: "home-perrot", surname: "Perrot", district: "bastille-lyon", address: "Rue de Lyon 21", members: [
    ["Sebastien", "A", "Bus driver", "ratp-dispatch", "Walk", "Practical", ["06:00", "14:30"]],
    ["Aurelie", "A", "Brasserie cook", "brasserie-bastille", "Walk", "Sociable", ["10:00", "18:30"]],
    pupil("Noemie", "ecole-francs-bourgeois", "Bus", "Curious"),
    ["Gaston", "E", "Joiner", "atelier-faubourg", "Walk", "Methodical"],
  ] },
  { id: "home-oliveira", surname: "Oliveira", district: "bastille-lyon", address: "Rue de Charenton 53", members: [
    ["Tiago", "A", "Bike mechanic", "atelier-faubourg", "Walk", "Inventive"],
    ["Beatriz", "A", "Server", "brasserie-bastille", "Walk", "Sociable", ["11:00", "22:00"]],
    ["Mateus", "S", "University student", "bibliotheque-historique", "Bicycle", "Playful"],
  ] },
  { id: "home-takahashi", surname: "Takahashi", district: "bastille-lyon", address: "Boulevard Henri IV 38", members: [
    ["Kenji", "A", "Cabinetmaker", "atelier-faubourg", "Bicycle", "Practical"],
    ["Aoi", "A", "Restorer", "palais-du-louvre", "Bus", "Observant", ["09:00", "18:00"]],
    pupil("Ren", "lycee-henri-iv", "Bus", "Playful"),
  ] },
  // Champs-Elysees & Tour Eiffel: Rue Saint-Dominique and Avenue Marceau
  { id: "home-duval", surname: "Duval", district: "champs-elysees-eiffel", address: "Rue Saint-Dominique 48", members: [
    ["Valentin", "A", "Tower guide", "tour-eiffel", "Walk", "Observant", ["09:00", "18:00"]],
    ["Amelie", "A", "Summit host", "tour-eiffel", "Walk", "Sociable", ["09:30", "18:30"]],
    pupil("Mathis", "ecole-francs-bourgeois", "Bus", "Curious"),
  ] },
  { id: "home-fabre", surname: "Fabre", district: "champs-elysees-eiffel", address: "Avenue Marceau 32", members: [
    ["Romain", "A", "Terrace guide", "arc-de-triomphe", "Walk", "Methodical", ["09:00", "18:00"]],
    ["Salome", "A", "Cafe server", "cafe-champs-elysees", "Walk", "Sociable", ["08:00", "17:00"]],
    ["Odette", "E", "Monument volunteer", "arc-de-triomphe", "Walk", "Patient"],
  ] },
];

// Who is family across households: grandparents, siblings and cousins in other districts.
export const extendedFamilies: readonly [string, string, string][] = [
  ["home-girard", "home-moreau", "Henri and Colette Girard are Claire Moreau's parents; Sunday lunch alternates between their apartments."],
  ["home-fontaine", "home-laurent", "Paul and Genevieve Fontaine are Margaux Laurent's parents and meet Chloe after school on Wednesdays."],
  ["home-blanchard", "home-mercier", "Madeleine Blanchard is Lucie Mercier's aunt in Le Marais."],
  ["home-delacroix", "home-chevalier", "Bernard and Suzanne Delacroix are Celine Chevalier's parents."],
  ["home-kim", "home-oliveira", "Marc Kim and Tiago Oliveira are brothers-in-law."],
  ["home-nguyen", "home-takahashi", "Sophie Nguyen and Aoi Takahashi are colleagues and cousins by marriage."],
  ["home-laurent", "home-duval", "Antoine Laurent and Valentin Duval compare museum and tower tour notes on weekends."],
];

// What a resident likes to do and wants to do this week, by trait.
export const interests: Readonly<Record<string, [hobby: string, goal: string]>> = {
  Methodical: ["cataloguing old Seine bridge engravings", "sort the box of neighborhood photographs from the 1960s"],
  Patient: ["tending window-box geraniums above the courtyard", "teach a neighbor to mend a wool scarf"],
  Curious: ["reading the blue enamel plaques on corner facades", "find out which architect rebuilt the courtyard staircase"],
  Sociable: ["organizing the street's Bastille Day dinner table", "gather neighbors for coffee by the fountain"],
  Observant: ["sketching barges and herons along the stone quays", "compare this week's rain notes with a neighbor"],
  Practical: ["fixing neighbors' bicycle lamps and bells", "oil the timber shutters along the courtyard"],
  Inventive: ["restoring a vintage Velib cargo rack", "build a warm reading lamp for the concierge loge"],
  Playful: ["playing petanque on the gravel paths", "win the next round of the brasserie trivia night"],
};
