// Where a society sits on a real map and the place its world opens on.
import { z } from "zod";

// An area of the city's areas.geo.json, or a drawn polygon of latitude, longitude points (docs/cities.md).
export const mapAreaSchema = z.union([
  z.strictObject({ area: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), crop: z.boolean().optional() }),
  z.strictObject({
    polygon: z.array(z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)])).min(3),
    crop: z.boolean().optional(),
  }),
]);

export const worldFocusSchema = z.strictObject({
  place: z.string().min(1),
  floor: z.number().int().min(0).optional(),
  lock: z.boolean().optional(),
  // People the world opens close on, inside the place: their faces and looks are the first thing shown.
  people: z.array(z.string().min(1)).optional(),
});

export type MapArea = z.infer<typeof mapAreaSchema>;
export type WorldFocus = z.infer<typeof worldFocusSchema>;
