// A city's own air: how far one sees on a typical clear day and what its aerosol is like, which the street view's sky
// reads (docs/weather.md, "Sky and air"). Weather then thins or thickens it: humidity swells the haze, rain and fog
// cut the visibility, a low deck lowers the ceiling.
import { z } from "zod";

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i, "Use a #rrggbb hex colour.");

export const cityAirSchema = z.strictObject({
  // Typical horizontal visibility on a dry, clear day, in kilometres (Koschmieder: extinction 3.912 / visibility).
  visibilityKm: z.number().min(2).max(120),
  // Angstrom exponent of the aerosol: about 1.3 to 1.6 for fine urban and traffic particles, 0.3 to 0.8 for coarse
  // sea salt and dust. Higher makes the haze bluer, lower makes it whiter.
  angstrom: z.number().min(0).max(2.5).optional(),
  // Share of the aerosol's extinction that scatters rather than absorbs (single-scattering albedo): about 0.97 for
  // clean marine air, 0.85 to 0.9 for sooty city air, which greys and browns the haze.
  albedo: z.number().min(0.5).max(1).optional(),
  // Height of the mixed layer the aerosol fills, in metres.
  mixingM: z.number().min(200).max(4000).optional(),
  // The colour the city's lights give the night sky and cloud bases, and how strong (0 to 1).
  glow: hexColor.optional(),
  glowLevel: z.number().min(0).max(1).optional(),
});
export type CityAir = z.infer<typeof cityAirSchema>;

export interface FullCityAir { visibilityKm: number; angstrom: number; albedo: number; mixingM: number; glow: string; glowLevel: number }

// A city with no air of its own: clean temperate air.
export const defaultCityAir: FullCityAir = {
  visibilityKm: 30, angstrom: 1.2, albedo: 0.93, mixingM: 1200, glow: "#c88a5a", glowLevel: 0.5,
};

export const fullCityAir = (air: CityAir | undefined): FullCityAir => ({
  visibilityKm: air?.visibilityKm ?? defaultCityAir.visibilityKm, angstrom: air?.angstrom ?? defaultCityAir.angstrom,
  albedo: air?.albedo ?? defaultCityAir.albedo, mixingM: air?.mixingM ?? defaultCityAir.mixingM,
  glow: air?.glow ?? defaultCityAir.glow, glowLevel: air?.glowLevel ?? defaultCityAir.glowLevel,
});
