// A group's weekly meeting (a club every Saturday at 10:00 at the café): where, on which weekdays, from when and for
// how long. Saved on the group as `team.meets`; `group-meetings.ts` turns it into each member's day.
import { z } from "zod";
import { weekdaySchema } from "../population/schema.ts";

export const groupMeetingSchema = z.strictObject({
  place: z.string().min(1),
  days: z.array(weekdaySchema).min(1),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u, "Use a 24-hour time such as 10:00."),
  minutes: z.number().int().min(15).max(720),
});
export type GroupMeeting = z.infer<typeof groupMeetingSchema>;
