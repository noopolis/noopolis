// A household's own day at home: when it sits down to breakfast and to dinner, where its region eats at other hours
// than the usual ones (home-meals.ts), and the moments everyone at home keeps together at a window (a neighbourhood's
// evening applause). Saved on the household as `team.homeDay`; the view's home routine reads it. Looks and timing only.
import { z } from "zod";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u, "Use a 24-hour time such as 21:00.");

/** What the household does at the window: looks out, or claps. */
export const HOME_MOMENT_ACTS = ["window", "applaud"] as const;
export type HomeMomentAct = (typeof HOME_MOMENT_ACTS)[number];

export const homeMomentSchema = z.strictObject({
  at: time,
  minutes: z.number().int().min(1).max(120),
  act: z.enum(HOME_MOMENT_ACTS),
  label: z.string().optional(),
});

export const homeDaySchema = z.strictObject({
  // When breakfast and dinner start, instead of the times the members' days give.
  breakfast: time.optional(),
  dinner: time.optional(),
  moments: z.array(homeMomentSchema).optional(),
});
export type HomeMoment = z.infer<typeof homeMomentSchema>;
export type HomeDay = z.infer<typeof homeDaySchema>;
