// How a small browser model acts: instead of hoping it writes a tool call, it fills in one decision, a JSON object
// naming one action and its fields. WebLLM holds the reply to the decision's JSON schema; Transformers.js picks the
// action and every listed value by constrained choice (`guidedDecision`) and writes only free text itself.
// The "reply" action ends the turn with one sentence. The tools' schemas never change; this turn's targets (the
// places, things and people in reach) reach the decoding grammar as enums, so the prompt stays the same every turn.
import type { ChatTool } from "./chat-adapter.ts";

/** A field's listed values, or values that depend on an earlier field (a thing's actions). */
interface Choices { options: Record<string, string[]>; patterns?: Record<string, string> }
export interface DecisionField { name: string; optional?: boolean; options?: string[]; by?: Choices & { field: string } }
/** This turn's targets by "tool.field", and fields whose values depend on another field's pick. */
export interface DecisionTargets {
  /** People seen or heard recently. Undefined means the caller has supplied no local context. */
  conversation?: readonly string[];
  fields: Record<string, string[]>;
  dependent?: Record<string, Choices & { on: string }>;
  /** Things in sight need not be in reach yet. */
  unavailable?: readonly string[];
}
export interface DecisionTool { name: string; description: string; fields: DecisionField[] }
export interface Decision { name: string; arguments: Record<string, string> }

export const REPLY: DecisionTool = { name: "reply", description: "Say in one short sentence what you do, and end your turn.", fields: [{ name: "text" }] };

interface FieldSchema { type?: string; enum?: unknown[] }
interface ObjectSchema { properties?: Record<string, FieldSchema>; required?: string[] }

/** The tools a small model can fill in: their required fields, when every one is a string. Browser decoders use required fields only. Schema endpoints can keep optional strings. */
export function decisionTools(tools: readonly ChatTool[], targets?: DecisionTargets, withOptional = false): DecisionTool[] {
  return tools.flatMap((tool) => {
    if (targets?.unavailable?.includes(tool.function.name)) return [];
    if (tool.function.name === "hand" && ["hand.item", "hand.to"].some(key => {
      const choices = targets?.fields[key];
      return choices?.length === 1 && choices[0] === "none";
    })) return [];
    const schema = (tool.function.parameters ?? {}) as ObjectSchema;
    const required = schema.required ?? [];
    const extra = withOptional ? Object.keys(schema.properties ?? {}).filter(k => !required.includes(k) && schema.properties?.[k]?.type === "string") : [];
    const fields = [...required, ...extra].map((name) => ({ name, schema: schema.properties?.[name] }));
    if (tool.function.name === REPLY.name || fields.some((field) => field.schema?.type !== "string")) return [];
    return [{
      name: tool.function.name,
      description: tool.function.description,
      fields: fields.map(({ name, schema: field }): DecisionField => {
        const fieldName = { name, ...(extra.includes(name) && { optional: true }) };
        const key = tool.function.name + "." + name;
        const dependent = targets?.dependent?.[key];
        if (dependent) return { ...fieldName, by: { field: dependent.on, options: dependent.options, ...(dependent.patterns && { patterns: dependent.patterns }) } };
        const options = targets?.fields[key] ?? field?.enum?.filter((value): value is string => typeof value === "string");
        return options?.length ? { ...fieldName, options } : fieldName;
      }),
    }];
  });
}

/** The decision as one JSON schema: an object per action, its name fixed and its listed values enumerated. */
export function decisionSchema(tools: readonly DecisionTool[]): object {
  const variant = (tool: DecisionTool, fixed: Record<string, string[]>) => ({
    type: "object",
    properties: {
      name: { type: "string", enum: [tool.name] },
      arguments: {
        type: "object",
        properties: Object.fromEntries(tool.fields.map((field) => {
          const pattern = field.by?.patterns?.[fixed[field.by.field]?.[0] ?? ""];
          if (pattern) return [field.name, { type: "string", pattern }];
          const options = fixed[field.name] ?? field.options;
          if (options) return [field.name, { type: "string", enum: options }];
          // Silence is an explicit wait. Leave raw empty replies visible to the retry and observer.
          if (tool.name === "say" && field.name === "text" && !field.optional) return [field.name, { type: "string", minLength: 1 }];
          return [field.name, { type: "string" }];
        })),
        required: tool.fields.filter(field => !field.optional).map((field) => field.name),
        additionalProperties: false,
      },
    },
    required: ["name", "arguments"],
    additionalProperties: false,
  });
  // A field that depends on another becomes one variant per value of that other field.
  return {
    anyOf: tools.flatMap((tool) => {
      const by = tool.fields.find((field) => field.by);
      if (!by?.by) return [variant(tool, {})];
      const { field, options } = by.by;
      return dependentKeys(options).map((key) => variant(tool, { [field]: [key], [by.name]: options[key] ?? ["none"] }));
    }),
  };
}

const dependentKeys = (options: Record<string, string[]>): string[] => (Object.keys(options).length ? Object.keys(options) : ["none"]);
const fieldPattern = (field: DecisionField, values: Record<string, string>) => field.by?.patterns?.[values[field.by.field] ?? ""];
const fieldOptions = (field: DecisionField, values: Record<string, string>): string[] | undefined =>
  fieldPattern(field, values) ? undefined : field.by ? field.by.options[values[field.by.field] ?? ""] ?? ["none"] : field.options;

/** Tokens for a decision written in one go (WebLLM): `perField` for each field of the longest action, and room for
 * the JSON around them. A flat cap cut a message off mid-text, and the call was lost. */
export const decisionBudget = (tools: readonly DecisionTool[], perField: number): number =>
  32 + perField * Math.max(1, ...tools.map((tool) => tool.fields.length));

/** The actions, one line each, for the end of the system prompt. */
export function decisionPrompt(tools: readonly DecisionTool[]): string {
  const listed = tools.map((tool) => "- " + tool.name + " {" + tool.fields.map((field) => field.name + (field.optional ? "?" : "")).join(", ") + "}: " + tool.description).join("\n");
  return "\n\n# Actions\n" + listed + "\n\nPick one action. Reply with only a JSON object: {\"name\": action, \"arguments\": {fields}}.";
}

/** A decision read from JSON text, or null when it names no offered action or misses a field. */
export function readDecision(text: string, tools: readonly DecisionTool[], strict = false): Decision | null {
  try {
    const parsed = JSON.parse(strict ? text : text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as { name?: unknown; arguments?: unknown };
    const args = parsed.arguments as Record<string, unknown> | undefined;
    if (!args || typeof args !== "object") return null;
    if (strict && (Array.isArray(args) || Object.keys(parsed).length !== 2)) return null;
    // Strict JSON may list disjoint argument shapes for the same
    // operation. A single complete variant must accept every field.
    for (const tool of tools) {
      if (tool.name !== parsed.name) continue;
      if (strict && Object.keys(args).some(k => !tool.fields.some(f => f.name === k))) continue;
      const values = readFields(tool, args);
      if (values) return { name: tool.name, arguments: values };
      if (!strict) break;
    }
    return null;
  } catch { return null; }
}

function readFields(tool: DecisionTool, args: Record<string, unknown>) {
  const values: Record<string, string> = {};
  for (const field of tool.fields) {
    if (field.optional && !Object.hasOwn(args, field.name)) continue;
    const value = args[field.name];
    const options = fieldOptions(field, values);
    const pattern = fieldPattern(field, values);
    if (typeof value !== "string" || (options && !options.includes(value)) || (pattern && !new RegExp(pattern, "u").test(value))) return null;
    values[field.name] = value;
  }
  return values;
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
    const options = fieldOptions(field, values);
    if (options) {
      const chosen = await generator.choose(text, options.map(quoted));
      value = options.find((option) => quoted(option) === chosen) ?? options[0] ?? "";
    } else {
      const written = await generator.write(text, maxTokens);
      value = (written.split("\"")[0] ?? "").replace(/\s+/g, " ").trim();
    }
    values[field.name] = value;
    text += quoted(value);
  }
  return { name: tool.name, arguments: values };
}
