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
    alt: "Aerial simulation pass over Berlin past the TV tower with S-Bahn trains, trams, cars and pedestrians.",
    osmCredit: true,
  },
  {
    id: "amsterdam-canals",
    kind: "video",
    shotLabel: "Street pass",
    city: "Amsterdam",
    location: "Westermarkt & Prinsengracht",
    alt: "Low pass along Amsterdam canals with trams crossing bridges, cyclists and pedestrians outside shops.",
    osmCredit: true,
  },
  {
    id: "paris-eiffel",
    kind: "video",
    shotLabel: "Aerial",
    city: "Paris",
    location: "Tour Eiffel & Seine",
    alt: "Aerial simulation glide over the Eiffel Tower, the Seine and surrounding Parisian boulevards.",
    osmCredit: true,
  },
  {
    id: "florence-ponte-vecchio",
    kind: "video",
    shotLabel: "Street pass",
    city: "Florence",
    location: "Ponte Vecchio & Arno",
    alt: "Low oblique pass over the Ponte Vecchio and Arno river with bridge shops and pedestrian crossings.",
    osmCredit: true,
  },
  {
    id: "rome-forum",
    kind: "video",
    shotLabel: "Street pass",
    city: "Imperial Rome",
    location: "Colosseum & Forum Romanum",
    alt: "Simulation pass across AD 320 Rome as citizens walk between the Forum Romanum and the Colosseum.",
    osmCredit: false,
  },
  {
    id: "athens-acropolis",
    kind: "still",
    shotLabel: "Still",
    city: "Classical Athens",
    location: "Acropolis & Agora",
    alt: "Morning panorama across the Athenian Agora up to the Parthenon on the Acropolis.",
    osmCredit: false,
  },
  {
    id: "amsterdam-street-life",
    kind: "still",
    shotLabel: "Still",
    city: "Amsterdam",
    location: "Rokin & Canal Shops",
    alt: "Ground-level still of trams, bike lanes and inhabitants walking outside canal-front shops in Amsterdam.",
    osmCredit: true,
  },
];
