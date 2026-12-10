// Slide metadata for the landing page slideshow. Every clip is pre-recorded from the Noopolis app
// (packages/builder/scripts/capture-landing-media.ts); holdMs is how long a slide shows before the next dissolves
// in, so each clip is still playing through its dissolve.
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
    id: "amsterdam-canals",
    kind: "video",
    shotLabel: "Fly-over",
    city: "Amsterdam",
    location: "Westerkerk & Dam",
    holdMs: 8_600,
    alt: "Evening glide from the Westerkerk tower over Amsterdam's canal ring to the Royal Palace on Dam Square.",
  },
  {
    id: "paris-eiffel",
    kind: "video",
    shotLabel: "Aerial",
    city: "Paris",
    location: "Tour Eiffel & Champ de Mars",
    holdMs: 8_600,
    alt: "Golden-hour orbit around the Eiffel Tower above the Seine and the Champ de Mars.",
  },
  {
    id: "berlin-tv-tower",
    kind: "video",
    shotLabel: "Aerial",
    city: "Berlin",
    location: "Fernsehturm & Rotes Rathaus",
    holdMs: 8_600,
    alt: "Afternoon orbit around the Berlin TV tower above Alexanderplatz and the red-brick Rotes Rathaus.",
  },
  {
    id: "berlin-reichstag",
    kind: "video",
    shotLabel: "Aerial",
    city: "Berlin",
    location: "Reichstag & Brandenburger Tor",
    holdMs: 8_600,
    alt: "Sunlit arc from the Brandenburg Gate across Pariser Platz to the Reichstag's glass dome.",
  },
  {
    id: "new-york-midtown",
    kind: "video",
    shotLabel: "Aerial",
    city: "New York",
    location: "Midtown & Empire State Building",
    holdMs: 8_600,
    alt: "Late-afternoon orbit over Midtown Manhattan from the Empire State Building to One Vanderbilt and Grand Central.",
  },
  {
    id: "rome-forum",
    kind: "video",
    shotLabel: "Aerial",
    city: "Imperial Rome",
    location: "Forum Romanum & Colosseum",
    holdMs: 8_600,
    alt: "Golden-hour glide along the Via Sacra in AD 320 Rome to the Flavian Amphitheatre.",
  },
  {
    id: "tokyo-marunouchi",
    kind: "video",
    shotLabel: "Aerial",
    city: "Tokyo",
    location: "Marunouchi & Tokyo Station",
    holdMs: 8_600,
    alt: "Morning orbit over the Tokyo Station tracks to its red-brick Marunouchi building and the towers behind it.",
  },
  {
    id: "florence-ponte-vecchio",
    kind: "video",
    shotLabel: "Aerial",
    city: "Florence",
    location: "Ponte Vecchio, Arno & Duomo",
    holdMs: 7_600,
    alt: "Morning rain clearing along the Arno from Ponte Vecchio past Palazzo Vecchio to the Florence Duomo.",
  },
  {
    id: "athens-acropolis",
    kind: "video",
    shotLabel: "Aerial",
    city: "Classical Athens",
    location: "Agora & Parthenon",
    holdMs: 8_600,
    alt: "Dawn fly-over over the Athenian Agora rising up the Acropolis slope to the Parthenon.",
  },
  {
    id: "berlin-alexanderplatz",
    kind: "video",
    shotLabel: "Street pass",
    city: "Berlin",
    location: "Alexanderplatz & Stadtbahn",
    holdMs: 7_600,
    alt: "Low morning-rush pass over Alexanderplatz where S-Bahn trains, trams, buses, cars and pedestrians cross.",
  },
  {
    id: "berlin-hauptbahnhof-platform",
    kind: "video",
    shotLabel: "Street pass",
    city: "Berlin",
    location: "Hauptbahnhof Stadtbahn",
    holdMs: 20_400,
    alt: "Platform-level view as an S-Bahn train arrives, dwells and departs at Berlin Hauptbahnhof.",
  },
  {
    id: "berlin-alexanderplatz-crossing",
    kind: "video",
    shotLabel: "Street pass",
    city: "Berlin",
    location: "Spandauer Straße",
    holdMs: 17_400,
    alt: "Street-level morning traffic on Spandauer Straße near Alexanderplatz with trams, buses and cars passing.",
  },
];
