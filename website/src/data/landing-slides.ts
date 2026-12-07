// Slide metadata for the landing page slideshow. Every clip is pre-recorded from the Noopolis app.
export interface LandingSlide {
  readonly id: string;
  readonly kind: "video" | "still";
  readonly shotLabel: "Aerial" | "Fly-over" | "Street pass";
  readonly city: string;
  readonly location: string;
  readonly alt: string;
  readonly holdMs?: number;
}

export const LANDING_SLIDES: readonly LandingSlide[] = [
  {
    id: "berlin-tv-tower",
    kind: "video",
    shotLabel: "Aerial",
    city: "Berlin",
    location: "Fernsehturm & Museum Island",
    alt: "Aerial fly-over from the Berlin TV tower across the Spree onto Museum Island and Berliner Dom at golden hour.",
  },
  {
    id: "amsterdam-canals",
    kind: "video",
    shotLabel: "Fly-over",
    city: "Amsterdam",
    location: "Canal Ring & Westerkerk",
    alt: "Golden-hour fly-over along Amsterdam's canal ring as a dusk rainstorm rolls in over Westerkerk.",
  },
  {
    id: "paris-eiffel",
    kind: "video",
    shotLabel: "Aerial",
    city: "Paris",
    location: "Louvre, Seine & Tour Eiffel",
    alt: "Dusk fly-over from the Louvre courtyard and glass pyramid along the Seine to the Eiffel Tower.",
  },
  {
    id: "florence-ponte-vecchio",
    kind: "video",
    shotLabel: "Aerial",
    city: "Florence",
    location: "Ponte Vecchio, Arno & Duomo",
    alt: "Morning rain clearing along the Arno from Ponte Vecchio past Palazzo Vecchio to the Florence Duomo.",
  },
  {
    id: "rome-forum",
    kind: "video",
    shotLabel: "Aerial",
    city: "Imperial Rome",
    location: "Forum Romanum & Colosseum",
    alt: "Golden-hour fly-over across the Forum Romanum and Via Sacra toward the Colosseum in AD 320 Rome.",
  },
  {
    id: "athens-acropolis",
    kind: "video",
    shotLabel: "Aerial",
    city: "Classical Athens",
    location: "Agora & Parthenon",
    alt: "Dawn fly-over over the Athenian Agora rising up the Acropolis slope to the Parthenon.",
  },
  {
    id: "berlin-alexanderplatz",
    kind: "video",
    shotLabel: "Street pass",
    city: "Berlin",
    location: "Alexanderplatz & Stadtbahn",
    alt: "Low morning-rush pass over Alexanderplatz where S-Bahn trains, trams, buses, cars and pedestrians cross.",
  },
  {
    id: "berlin-hauptbahnhof-platform",
    kind: "video",
    shotLabel: "Street pass",
    city: "Berlin",
    location: "Hauptbahnhof Stadtbahn",
    holdMs: 22_000,
    alt: "Platform-level view as S-Bahn trains arrive and depart at Berlin Hauptbahnhof.",
  },
  {
    id: "berlin-alexanderplatz-crossing",
    kind: "video",
    shotLabel: "Street pass",
    city: "Berlin",
    location: "Spandauer Straße",
    holdMs: 19_000,
    alt: "Street-level morning traffic on Spandauer Straße near Alexanderplatz with trams, buses, cars and crossing pedestrians.",
  },
];
