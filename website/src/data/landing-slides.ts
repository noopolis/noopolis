// Slide metadata for the landing page slideshow. Every asset is pre-recorded from the Noopolis app.
export interface LandingSlide {
  readonly id: string;
  readonly kind: "video" | "still";
  readonly shotLabel: "Aerial" | "Street pass" | "Still";
  readonly city: string;
  readonly location: string;
  readonly alt: string;
  readonly osmCredit: boolean;
}

export const LANDING_SLIDES: readonly LandingSlide[] = [
  {
    id: "berlin-tv-tower",
    kind: "video",
    shotLabel: "Aerial",
    city: "Berlin",
    location: "Fernsehturm & Alexanderplatz",
    alt: "Morning rush pass near the Berlin TV tower with S-Bahn trains on the viaduct, trams, buses, cars and commuters.",
    osmCredit: true,
  },
  {
    id: "amsterdam-canals",
    kind: "video",
    shotLabel: "Street pass",
    city: "Amsterdam",
    location: "Muntplein & Rokin Canal",
    alt: "Low street pass along the Amsterdam canal with GVB trams curving past Munttoren, car traffic and commuters.",
    osmCredit: true,
  },
  {
    id: "paris-eiffel",
    kind: "video",
    shotLabel: "Street pass",
    city: "Paris",
    location: "Tour Eiffel & Champ de Mars",
    alt: "Low pass at the Eiffel Tower with Parisians walking and gathering on Champ de Mars below the iron arches.",
    osmCredit: true,
  },
  {
    id: "florence-ponte-vecchio",
    kind: "video",
    shotLabel: "Street pass",
    city: "Florence",
    location: "Ponte Vecchio & Piazza della Signoria",
    alt: "Close pass over the Ponte Vecchio and Piazza della Signoria with pedestrians crossing the bridge and standing outside shops.",
    osmCredit: true,
  },
  {
    id: "rome-forum",
    kind: "video",
    shotLabel: "Street pass",
    city: "Imperial Rome",
    location: "Forum Romanum",
    alt: "Street-level pass over the morning Forum Romanum crowd walking between the Curia and basilicas in AD 320 Rome.",
    osmCredit: false,
  },
  {
    id: "athens-acropolis",
    kind: "still",
    shotLabel: "Still",
    city: "Classical Athens",
    location: "Agora & Pnyx",
    alt: "Morning still across the Athenian Agora as citizens walk and gather around the Stoa and Pnyx.",
    osmCredit: false,
  },
  {
    id: "berlin-street-rush",
    kind: "still",
    shotLabel: "Still",
    city: "Berlin",
    location: "Karl-Liebknecht-Straße",
    alt: "Street-level morning rush in Berlin with a yellow tram, double-decker bus, car traffic, cyclists and pedestrians.",
    osmCredit: true,
  },
];
