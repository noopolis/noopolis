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
    shotLabel: "Street pass",
    city: "Berlin",
    location: "Karl-Liebknecht-Straße & Marx-Engels-Forum",
    alt: "Street pass along Karl-Liebknecht-Straße in Berlin with BVG buses, trams, cars and pedestrians beside St. Marienkirche.",
    osmCredit: true,
  },
  {
    id: "amsterdam-canals",
    kind: "video",
    shotLabel: "Street pass",
    city: "Amsterdam",
    location: "Dam Square & Rokin",
    alt: "Street pass across Dam Square and Rokin in Amsterdam with GVB trams curving past the Royal Palace and sunlit square crowds.",
    osmCredit: true,
  },
  {
    id: "paris-eiffel",
    kind: "video",
    shotLabel: "Street pass",
    city: "Paris",
    location: "Tour Eiffel & Champ de Mars",
    alt: "Street pass along Champ de Mars beneath the Eiffel Tower arches with crowds and RATP Bus 42 crossing.",
    osmCredit: true,
  },
  {
    id: "florence-ponte-vecchio",
    kind: "video",
    shotLabel: "Street pass",
    city: "Florence",
    location: "Piazza della Signoria & Palazzo Vecchio",
    alt: "Close pass across Piazza della Signoria in Florence with pedestrians walking and standing outside Palazzo Vecchio and shops.",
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
    location: "Agora & Stoa",
    alt: "Morning still across the Athenian Agora as citizens walk and gather around the Tholos and Stoa.",
    osmCredit: false,
  },
  {
    id: "berlin-street-rush",
    kind: "still",
    shotLabel: "Still",
    city: "Berlin",
    location: "Fernsehturm & Alexanderplatz",
    alt: "Morning rush overview near the Berlin TV tower with S-Bahn trains on the viaduct, trams, buses, cars and commuters.",
    osmCredit: true,
  },
];
