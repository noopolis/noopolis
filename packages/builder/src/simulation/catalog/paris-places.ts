// Paris's five districts and the places in them, as world-agnostic data: each place names its district, what it
// is for (building use and multi-function affordances with opening hours) and never where it stands.
import { minuteOf, type PlaceAffordance } from "@noopolis/model";

export interface ParisDistrict { id: string; name: string; streets: string; description: string }
export interface ParisPlace {
  id: string;
  name: string;
  district: string;
  // The building use (a place kind); an outdoor place (a square or garden) is laid out as a park.
  use: string;
  outdoor?: true;
  school?: true;
  description: string;
  affordances: PlaceAffordance[];
}

export const parisDistricts: readonly ParisDistrict[] = [
  { id: "ile-de-la-cite", name: "Ile de la Cite", streets: "Quai de l'Horloge, Rue Chanoinesse and the Parvis Notre-Dame",
    description: "The river island heart of Paris around Notre-Dame, Hotel-Dieu, the Square du Vert-Galant and Hotel de Ville." },
  { id: "louvre-halles", name: "Louvre & Les Halles", streets: "Rue de Rivoli, Rue Montorgueil and Rue Saint-Honore",
    description: "Monumental limestone galleries of the Louvre, the Palais-Royal gardens, Saint-Eustache and the Montorgueil food street." },
  { id: "marais", name: "Le Marais", streets: "Rue des Francs-Bourgeois, Rue de Bretagne and Rue de Turenne",
    description: "Historic noble courtyards, Place des Vosges, the Marche des Enfants Rouges, Centre Pompidou and the local school." },
  { id: "quartier-latin", name: "Quartier Latin & Saint-Germain", streets: "Boulevard Saint-Germain, Rue Saint-Jacques and Rue de Buci",
    description: "The Left Bank quarter of lycees, bookshops, the historic library and storied boulevard cafes." },
  { id: "bastille-lyon", name: "Bastille & Gare de Lyon", streets: "Rue Saint-Antoine, Rue de Lyon and Rue de Charenton",
    description: "Eastern Paris from the Bastille brasseries and Faubourg craft workshops to the RATP dispatch at Gare de Lyon." },
  { id: "champs-elysees-eiffel", name: "Champs-Elysees & Tour Eiffel", streets: "Avenue des Champs-Elysees, Avenue Marceau and Rue Saint-Dominique",
    description: "Monumental western Paris along the Seine quays, Champ de Mars, Trocadero, the Eiffel Tower and the Etoile." },
];

const hours = (open: string, close: string): [number, number] => [minuteOf(open), minuteOf(close)];
type Hours = readonly [string, string];
const offer = (kind: string, satisfies: string[], [open, close]: Hours, apparatus?: string): PlaceAffordance =>
  ({ kind, satisfies, hours: hours(open, close), ...(apparatus && { apparatus }) });
const work = (open: Hours, apparatus: string): PlaceAffordance => offer("work", ["work"], open, apparatus);

const day: Hours = ["08:00", "18:00"];
const shop: Hours = ["07:00", "19:00"];

export const parisPlaces: readonly ParisPlace[] = [
  // Ile de la Cite
  { id: "notre-dame", name: "Cathedrale Notre-Dame", district: "ile-de-la-cite", use: "temple",
    description: "The cathedral on the Parvis: daily services, organ recitals and a limestone nave open to all.",
    affordances: [offer("worship", ["worship"], ["08:00", "21:00"], "ideological"),
      offer("social", ["social", "leisure"], ["09:00", "21:00"], "ideological"), work(["07:30", "21:00"], "ideological")] },
  { id: "hotel-dieu", name: "Hotel-Dieu Care Post", district: "ile-de-la-cite", use: "clinic",
    description: "The island hospital and walk-in care post across the square from Notre-Dame.",
    affordances: [offer("care", ["care"], ["08:00", "20:00"], "governance"), work(["07:30", "20:00"], "governance")] },
  { id: "square-vert-galant", name: "Square du Vert-Galant", district: "ile-de-la-cite", use: "park", outdoor: true,
    description: "The willow-shaded prow of Ile de la Cite beneath Pont Neuf where neighbors meet by the Seine.",
    affordances: [offer("social", ["social", "leisure"], ["00:00", "24:00"]), offer("rest", ["energy", "leisure"], ["00:00", "24:00"])] },
  { id: "hotel-de-ville", name: "Hotel de Ville", district: "ile-de-la-cite", use: "city-hall",
    description: "The municipal hall across the river bridge where the council sits, permits are issued and civic disputes are heard.",
    affordances: [work(day, "governance"), offer("errands", ["errands"], ["09:00", "17:00"], "governance"),
      offer("adjudicate", ["adjudicate", "errands"], ["09:00", "17:00"], "governance")] },
  // Louvre & Les Halles
  { id: "palais-du-louvre", name: "Palais du Louvre", district: "louvre-halles", use: "museum",
    description: "The former royal palace and national museum flanking the glass pyramid and stone courtyards.",
    affordances: [offer("social", ["social", "leisure"], ["09:00", "18:00"], "ideological"), work(["08:30", "18:30"], "ideological")] },
  { id: "saint-eustache", name: "Eglise Saint-Eustache", district: "louvre-halles", use: "temple",
    description: "The parish church beside Les Halles, known for its great organ, choir rehearsals and quiet chapels.",
    affordances: [offer("worship", ["worship"], ["09:00", "20:00"], "ideological"),
      offer("social", ["social", "leisure"], ["10:00", "21:00"], "ideological"), work(["08:30", "21:00"], "ideological")] },
  { id: "jardin-palais-royal", name: "Jardin du Palais-Royal", district: "louvre-halles", use: "park", outdoor: true,
    description: "The arcaded lime-tree garden behind the Comedie-Francaise with gravel alleys, fountains and benches.",
    affordances: [offer("social", ["social", "leisure"], ["07:30", "22:00"]), offer("rest", ["energy", "leisure"], ["07:30", "22:00"])] },
  { id: "boulangerie-montorgueil", name: "Boulangerie Montorgueil", district: "louvre-halles", use: "cafe",
    description: "An early-morning bakery and corner counter on Rue Montorgueil serving croissants, loaves and espresso.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["06:30", "19:30"], "economic"),
      offer("social", ["social", "leisure"], ["06:30", "19:30"], "economic"), work(["05:00", "19:30"], "economic")] },
  // Le Marais
  { id: "place-des-vosges", name: "Place des Vosges", district: "marais", use: "park", outdoor: true,
    description: "The symmetrical brick-and-stone square of the Marais with clipped lawns, arcades and gravel paths.",
    affordances: [offer("social", ["social", "leisure"], ["08:00", "21:30"]), offer("rest", ["energy", "leisure"], ["08:00", "21:30"])] },
  { id: "ecole-francs-bourgeois", name: "Ecole des Francs-Bourgeois", district: "marais", use: "school", school: true,
    description: "The neighborhood primary school set inside a former Marais courtyard.",
    affordances: [offer("teach", ["school", "teach", "social"], ["08:00", "16:30"], "ideological"), work(["07:30", "17:00"], "ideological")] },
  { id: "centre-pompidou", name: "Centre Pompidou", district: "marais", use: "museum",
    description: "The colour-coded steel cultural house on Plateau Beaubourg with public reading rooms and galleries.",
    affordances: [offer("social", ["social", "leisure"], ["11:00", "22:00"], "ideological"), work(["10:00", "22:00"], "ideological")] },
  { id: "marche-enfants-rouges", name: "Marche des Enfants Rouges", district: "marais", use: "market",
    description: "The oldest covered market in Paris, with vegetable stalls, cheeses, flowers and long lunch tables.",
    affordances: [offer("store_goods", ["store_goods", "shopping"], shop, "economic"),
      offer("eating", ["eating", "hunger", "social"], ["08:30", "20:00"], "economic"), work(shop, "economic")] },
  // Quartier Latin & Saint-Germain
  { id: "lycee-henri-iv", name: "Lycee Henri-IV", district: "quartier-latin", use: "school", school: true,
    description: "The historic Left Bank secondary school atop the Montagne Sainte-Genevieve.",
    affordances: [offer("teach", ["school", "teach", "social"], ["08:00", "17:00"], "ideological"), work(["07:30", "17:30"], "ideological")] },
  { id: "cafe-de-flore", name: "Cafe de Flore", district: "quartier-latin", use: "cafe",
    description: "The boulevard terrace and mahogany-panelled cafe where writers, students and neighbors gather until late.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["07:30", "24:00"], "economic"),
      offer("social", ["social", "leisure"], ["07:30", "24:00"], "economic"), work(["07:00", "24:00"], "economic")] },
  { id: "shakespeare-and-company", name: "Shakespeare and Company", district: "quartier-latin", use: "press",
    description: "The timber-beamed Left Bank bookshop and small press facing Notre-Dame across the Seine.",
    affordances: [work(["09:00", "20:00"], "ideological"), offer("shopping", ["shopping", "errands"], ["10:00", "20:00"], "economic")] },
  { id: "bibliotheque-historique", name: "Bibliotheque Historique", district: "quartier-latin", use: "library",
    description: "A calm reading library and city archive of Parisian maps, pamphlets and parish registers.",
    affordances: [offer("teach", ["teach", "school", "social"], ["09:00", "20:00"], "ideological"), work(["08:30", "20:00"], "governance")] },
  // Bastille & Gare de Lyon
  { id: "ratp-dispatch", name: "RATP Gare de Lyon Dispatch", district: "bastille-lyon", use: "depot",
    description: "The operations hall beside Gare de Lyon coordinating central Paris buses and suburban rail departures.",
    affordances: [work(["00:00", "24:00"], "economic")] },
  { id: "brasserie-bastille", name: "Brasserie de la Bastille", district: "bastille-lyon", use: "cafe",
    description: "A corner brasserie off Place de la Bastille serving hot lunches and late evening suppers.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["11:00", "24:00"], "economic"),
      offer("social", ["social", "leisure"], ["11:00", "24:00"], "economic"), work(["10:00", "24:00"], "economic")] },
  { id: "atelier-faubourg", name: "Atelier du Faubourg", district: "bastille-lyon", use: "workshop",
    description: "A courtyard joinery and bicycle workshop in the Faubourg Saint-Antoine repairing frames and timber shutters.",
    affordances: [work(["08:00", "18:00"], "economic"), offer("errands", ["errands"], ["09:00", "18:00"], "economic")] },
  { id: "banque-de-france", name: "Banque de France Bastille", district: "bastille-lyon", use: "bank",
    description: "A stone neighborhood branch keeping household accounts, guild deposits and municipal ledgers.",
    affordances: [offer("bank", ["bank", "errands"], ["09:00", "17:00"], "economic"), work(day, "economic")] },
  // Champs-Elysees & Tour Eiffel
  { id: "tour-eiffel", name: "Tour Eiffel", district: "champs-elysees-eiffel", use: "cafe",
    description: "The 330 m iron lattice tower on the Champ de Mars with lifts to its three observation platforms and summit champagne bar.",
    affordances: [offer("social", ["social", "leisure"], ["09:00", "23:30"], "ideological"),
      offer("eating", ["eating", "hunger", "social"], ["09:30", "23:00"], "economic"), work(["08:30", "23:30"], "ideological")] },
  { id: "arc-de-triomphe", name: "Arc de Triomphe", district: "champs-elysees-eiffel", use: "museum",
    description: "The 50 m triumphal arch at the centre of the Etoile roundabout, with its attic memorial hall and rooftop terrace reached by stairs.",
    affordances: [offer("social", ["social", "leisure"], ["09:00", "22:30"], "ideological"), work(["08:30", "22:30"], "ideological")] },
  { id: "cafe-champs-elysees", name: "Cafe des Champs-Elysees", district: "champs-elysees-eiffel", use: "cafe",
    description: "A tree-lined boulevard cafe on Avenue des Champs-Elysees serving espresso, pastries and evening suppers near the Etoile.",
    affordances: [offer("eating", ["eating", "hunger", "social"], ["07:30", "23:30"], "economic"),
      offer("social", ["social", "leisure"], ["07:30", "23:30"], "economic"), work(["07:00", "23:30"], "economic")] },
  { id: "champ-de-mars", name: "Champ de Mars", district: "champs-elysees-eiffel", use: "park", outdoor: true,
    description: "The broad formal lawn stretching south-east from the Eiffel Tower toward the Ecole Militaire.",
    affordances: [offer("social", ["social", "leisure"], ["00:00", "24:00"]), offer("rest", ["energy", "leisure"], ["00:00", "24:00"])] },
];

/** The place with this id; the tables are written so every lookup lands. */
export function parisPlace(id: string): ParisPlace {
  const place = parisPlaces.find((candidate) => candidate.id === id);
  if (!place) throw Error("Paris has no place " + id + ".");
  return place;
}
