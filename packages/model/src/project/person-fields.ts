// Parts of a person's shape kept apart from schema.ts: its trips and its mind.
import { z } from "zod";

export const tripSchema = z.looseObject({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  departure: z.string(),
  minutes: z.number(),
  mode: z.string(),
  channels: z.array(z.string()),
  party: z.string().optional(),
});

// Who decides for a person (agent-body.ts).
export const personMindSchema = z.object({
  body: z.enum(["mechanical", "llm"]).optional(),
  rules: z.enum(["deterministic", "stochastic"]).optional(),
  voice: z.boolean().optional(),
  // Inner parts that argue privately before the person speaks (project/inner-mind.ts); bodiless, never in the world.
  parts: z.array(z.object({ id: z.string().min(1), name: z.string(), voice: z.string() }).strict()).optional(),
  // The model a mechanical body's parts think on, as "provider/model".
  model: z.string().optional(),
}).strict();
