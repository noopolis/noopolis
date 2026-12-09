// How a small browser model acts: instead of hoping it writes a tool call, it fills in one decision, a JSON object
// naming one action and its fields. WebLLM holds the reply to the decision's JSON schema; Transformers.js picks the
// action and every listed value by constrained choice (`guidedDecision`) and writes only free text itself.
// The "reply" action ends the turn with one sentence.
import type { ChatTool } from "./chat-adapter.ts";

export interface DecisionField { name: string; options?: string[] }
export interface DecisionTool { name: string; description: string; fields: DecisionField[] }
export interface Decision { name: string; arguments: Record<string, string> }

export const REPLY: DecisionTool = { name: "reply", description: "Say in one short sentence what you do, and end your turn.", fields: [{ name: "text" }] };

interface FieldSchema { type?: string; enum?: unknown[] }
interface ObjectSchema { properties?: Record<string, FieldSchema>; required?: string[] }

/** The tools a small model can fill in: their required fields, when every one is a string. Optional fields are left out. */
export function decisionTools(tools: readonly ChatTool[]): DecisionTool[] {
  return tools.flatMap((tool) => {
    const schema = (tool.function.parameters ?? {}) as ObjectSchema;
    const fields = (schema.required ?? []).map((name) => ({ name, schema: schema.properties?.[name] }));
    if (tool.function.name === REPLY.name || fields.some((field) => field.schema?.type !== "string")) return [];
    return [{
      name: tool.function.name,
      description: tool.function.description,
      fields: fields.map(({ name, schema: field }) => {
        const options = field?.enum?.filter((value): value is string => typeof value === "string");
        return options?.length ? { name, options } : { name };
      }),
    }];
  });
}

/** The decision as one JSON schema: an object per action, its name fixed and its listed values enumerated. */
export function decisionSchema(tools: readonly DecisionTool[]): object {
  return {
    anyOf: tools.map((tool) => ({
      type: "object",
      properties: {
        name: { type: "string", enum: [tool.name] },
        arguments: {
          type: "object",
          properties: Object.fromEntries(tool.fields.map((field) => [field.name, field.options ? { type: "string", enum: field.options } : { type: "string" }])),
          required: tool.fields.map((field) => field.name),
          additionalProperties: false,
        },
      },
      required: ["name", "arguments"],
      additionalProperties: false,
    })),
  };
}

/** Tokens for a decision written in one go (WebLLM): `perField` for each field of the longest action, and room for
 * the JSON around them. A flat cap cut a message off mid-text, and the call was lost. */
export const decisionBudget = (tools: readonly DecisionTool[], perField: number): number =>
  32 + perField * Math.max(1, ...tools.map((tool) => tool.fields.length));

/** The actions, one line each, for the end of the system prompt. */
export function decisionPrompt(tools: readonly DecisionTool[]): string {
  const listed = tools.map((tool) => "- " + tool.name + " {" + tool.fields.map((field) => field.name).join(", ") + "}: " + tool.description).join("\n");
  return "\n\n# Actions\n" + listed + "\n\nPick one action. Reply with only a JSON object: {\"name\": action, \"arguments\": {fields}}.";
}

/** A decision read from JSON text, or null when it names no offered action or misses a field. */
export function readDecision(text: string, tools: readonly DecisionTool[]): Decision | null {
  try {
    const parsed = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as { name?: unknown; arguments?: unknown };
    const tool = tools.find((item) => item.name === parsed.name);
    const args = parsed.arguments as Record<string, unknown> | undefined;
    if (!tool || !args || typeof args !== "object") return null;
    const values: Record<string, string> = {};
    for (const field of tool.fields) {
      const value = args[field.name];
      if (typeof value !== "string" || (field.options && !field.options.includes(value))) return null;
      values[field.name] = value;
    }
    return { name: tool.name, arguments: values };
  } catch { return null; }
}

/** Continues the model's reply after `prefix`: `choose` must end on exactly one of `options`, `write` is free. */
export interface TextGenerator {
  choose: (prefix: string, options: readonly string[]) => Promise<string>;
  write: (prefix: string, maxTokens: number) => Promise<string>;
}

const quoted = (value: string): string => JSON.stringify(value).slice(1);

/** Fills in a decision step by step: the action and listed values by constrained choice, free fields as text. */
export async function guidedDecision(generator: TextGenerator, tools: readonly DecisionTool[], maxTokens: number): Promise<Decision> {
  let text = "{\"name\": \"";
  const picked = await generator.choose(text, tools.map((tool) => quoted(tool.name)));
  const tool = tools.find((item) => quoted(item.name) === picked) ?? tools[tools.length - 1];
  if (!tool) throw Error("No action to decide between.");
  text += picked + ", \"arguments\": {";
  const values: Record<string, string> = {};
  for (const [index, field] of tool.fields.entries()) {
    text += (index ? ", " : "") + JSON.stringify(field.name) + ": \"";
    let value: string;
    if (field.options) {
      const chosen = await generator.choose(text, field.options.map(quoted));
      value = field.options.find((option) => quoted(option) === chosen) ?? field.options[0] ?? "";
    } else {
      const written = await generator.write(text, maxTokens);
      value = (written.split("\"")[0] ?? "").replace(/\s+/g, " ").trim();
    }
    values[field.name] = value;
    text += quoted(value);
  }
  return { name: tool.name, arguments: values };
}
