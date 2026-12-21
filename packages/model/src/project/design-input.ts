// The input contract of a noopolis.design.v1 document: what an author (a person or a coding agent) may write. It is
// the full design schema with every frozen v1 default (design-defaults.ts) made optional and documented, and the
// closed vocabularies spelled out. `pnpm schema` publishes it as JSON Schema 2020-12.
import { z } from "zod";
import { COLORS, FORMAT, GROUP_TYPES } from "./model-schema.ts";
import { personSchema, societySchema, teamSchema } from "./schema.ts";
import { V1_DEFAULTS, V1_LAYOUT_WORLDS } from "./design-defaults.ts";
import { mapSymbols, type MapSymbol } from "../canvas/group-scope.ts";

const MAP_SYMBOLS = Object.keys(mapSymbols) as [MapSymbol, ...MapSymbol[]];

const idPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
const id = (what: string) => z.string().regex(idPattern).meta({ description: `The ${what}'s stable id: lowercase letters, digits and hyphens.` });
const derivedName = (what: string) =>
  z.string().min(1).optional().meta({ description: `The ${what}'s display name. Omitted, it is the id in words ("home-mara-julian" reads "Home Mara Julian").` });
const text = (what: string) => z.string().optional().meta({ description: what, default: "" });

export const teamInputSchema = teamSchema.extend({
  id: id("group"),
  name: derivedName("group"),
  parentId: z.string().nullable().optional().meta({ description: "The enclosing group's id, or null at the top.", default: V1_DEFAULTS.team.parentId }),
  color: z.enum(COLORS).optional().meta({ description: "The group's frame colour.", default: V1_DEFAULTS.team.color }),
  description: text("What the group is."),
  mode: z.enum(["swarm", "hierarchical"]).optional().meta({ description: "How members decide together.", default: V1_DEFAULTS.team.mode }),
  dynamics: text("How the group's members get along."),
  groupType: z.enum(GROUP_TYPES).optional().meta({ description: "What kind of group it is. A Household is a home its members live in." }),
  mapSymbol: z.enum(MAP_SYMBOLS).optional().meta({
    description: "The landmark the map draws for the group. Omitted, it follows the group type: a Household draws a house.",
  }),
}).meta({ id: "Group" });

export const personInputSchema = personSchema.extend({
  id: id("person"),
  name: derivedName("person"),
  role: z.string().optional().meta({ description: "The person's role.", default: V1_DEFAULTS.person.role }),
  story: text("The person's story."),
  goal: text("What the person wants."),
  instructions: text("Standing instructions."),
  teamIds: z.array(z.string()).optional().meta({
    description: "The groups the person belongs to. Omitted, a design with exactly one Household puts everyone in it.",
  }),
  tools: personSchema.shape.tools.optional().meta({ description: "The person's tool connections.", default: [] }),
}).meta({ id: "Person" });

export const societyInputSchema = societySchema.extend({
  id: id("project"),
  name: derivedName("project"),
  description: text("What the project is."),
  worldLayout: z.string().optional().meta({
    description: "The world's physical layout: a registry layout id. With no skin, the layout's v1 skin and behavior apply.",
    examples: Object.keys(V1_LAYOUT_WORLDS),
  }),
  teams: z.array(teamInputSchema).optional().meta({ default: [] }),
  people: z.array(personInputSchema).optional().meta({ default: [] }),
  relations: societySchema.shape.relations.optional().meta({ default: [] }),
}).meta({ id: "Society" });

/** Three residents of one Almagro flat applauding at 21:00: the smallest complete design. */
export const DESIGN_EXAMPLE = Object.freeze({
  format: FORMAT,
  society: {
    id: "evening", worldLayout: "buenos-aires-almagro",
    liveSession: { date: "2020-03-25", startMinute: 1258, simSecondsPerTick: 60, ticks: 12 },
    teams: [{ id: "home-mara-julian", groupType: "Household", homeDay: { moments: [{ at: "21:00", minutes: 5, act: "applaud" }] } }],
    people: [{ id: "mara" }, { id: "julian" }, { id: "ines" }],
  },
});

export const designInputSchema = z.strictObject({
  format: z.literal(FORMAT),
  society: societyInputSchema,
}).meta({
  title: "Noopolis design v1",
  description: "A Noopolis project. Fields left out take the frozen v1 defaults; unknown fields are kept.",
});

export type DesignInput = z.input<typeof designInputSchema>;

/** The input contract as JSON Schema 2020-12. */
export function designJsonSchema(): Record<string, unknown> {
  return {
    $id: "https://noopolis.ai/schemas/noopolis.design.v1.schema.json",
    ...z.toJSONSchema(designInputSchema, { target: "draft-2020-12", io: "input", unrepresentable: "any" }),
    examples: [DESIGN_EXAMPLE],
  };
}
