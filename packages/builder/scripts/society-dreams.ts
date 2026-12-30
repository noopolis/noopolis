// Nocturnal Jungian archetype dreaming engine for autonomous LLM residents.
// Lets each agent's inner archetypes (Persona, Shadow, Anima/Animus, etc.) unconsciously process the day's
// residue and repressed tensions during REM sleep, producing symbolic dreams + interpretations.
import type { AgentMindSpec } from "./society-bodies.ts";
import { inWorld } from "./in-world.ts";

export interface DreamResult {
  dream: string;
  interpretation: string;
  archetypes: string[];
  intensity: number;
  mood: string;
}

export type DreamAsk = (system: string, prompt: string) => Promise<string>;

const DAY_KINDS = new Set(["say", "heard", "phone", "phone-presented", "activity", "health", "pick", "encounter", "bank"]);

/** Extracts concise day residue (conversations, encounters, health, shopping) for one sleeping agent. */
export function extractDayResidue(
  record: readonly Record<string, unknown>[],
  agentId: string,
  nameOf: (id: string) => string,
  sinceIndex = 0,
): string[] {
  const slice = record.slice(sinceIndex);
  const out: string[] = [];
  for (const row of slice) {
    const kind = typeof row.kind === "string" ? row.kind : "";
    if (!DAY_KINDS.has(kind)) continue;
    const text = typeof row.text === "string" ? row.text.trim() : "";
    if (kind === "say" && row.agent === agentId && text) out.push("Said: " + text);
    else if (kind === "heard" && row.agent === agentId && text) out.push("Heard: " + text);
    else if ((kind === "phone" || kind === "phone-presented") && row.agent === agentId && text) out.push("Text: " + text);
    else if (kind === "encounter" && (row.agent === agentId || row.with === agentId)) {
      const other = row.agent === agentId ? String(row.with ?? "") : String(row.agent ?? "");
      out.push("Bumped into " + nameOf(other) + " on the " + String(row.where ?? "stairs"));
    } else if (kind === "health" && row.agent === agentId && text) out.push("Health: " + text);
    else if (kind === "pick" && row.agent === agentId) out.push("Shopped: " + String(row.item ?? ""));
  }
  return out.slice(-14);
}

const clipSentence = (text: string, max: number): string => {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return stop > max * 0.5 ? cut.slice(0, stop + 1).trim() : cut.trim();
};

/** Parses a JSON dream payload from the LLM with safe fallback for plain text. */
export function parseDreamReply(raw: string, fallbackArchetypes: readonly string[]): DreamResult | null {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const obj = parsed as Record<string, unknown>;
      const dream = inWorld(typeof obj.dream === "string" ? obj.dream.trim() : "");
      if (!dream) return null;
      const interpretation = typeof obj.interpretation === "string" ? obj.interpretation.trim() : "";
      const archetypes = Array.isArray(obj.archetypes) ? obj.archetypes.filter((x): x is string => typeof x === "string" && x.trim().length > 0) : [...fallbackArchetypes];
      const rawInt = typeof obj.intensity === "number" && Number.isFinite(obj.intensity) ? obj.intensity : 0.45;
      const mood = typeof obj.mood === "string" && obj.mood.trim() ? obj.mood.trim().toLowerCase() : "unsettled";
      return {
        dream: clipSentence(dream, 700),
        interpretation: clipSentence(interpretation, 450),
        archetypes: archetypes.length ? archetypes : [...fallbackArchetypes],
        intensity: Math.max(0.05, Math.min(1, rawInt)),
        mood,
      };
    }
  } catch {
    // Plain-text fallback below.
  }
  const plain = inWorld(cleaned.replace(/\s+/g, " ").trim());
  if (!plain) return null;
  return {
    dream: clipSentence(plain, 600),
    interpretation: "Unconscious processing of the day's unresolved tensions.",
    archetypes: [...fallbackArchetypes],
    intensity: 0.45,
    mood: "reflective",
  };
}

/** Runs one nocturnal REM dream synthesis framed by the active psyche lens (Jungian, BDI, IFS, or plain associative). */
export async function generateJungianDream(
  spec: AgentMindSpec,
  dayResidue: readonly string[],
  memories: readonly string[],
  ask: DreamAsk,
  dreamFraming?: string,
): Promise<DreamResult | null> {
  const parts = spec.parts?.length ? spec.parts : [{ name: "Shadow", voice: "Quietly surfaces what was avoided or unspoken today." }];
  const archetypeNames = parts.map((p) => p.name);
  const lensLine = dreamFraming?.trim()
    || ("Inner Jungian archetypes speaking unconsciously in sleep: " + parts.map((p) => p.name + " — " + p.voice).join(" | "));
  const system = [
    "You synthesize one brief, vivid nocturnal REM dream for " + spec.name + (spec.role ? " (" + spec.role + ")" : "") + ".",
    spec.story ? "Life context: " + spec.story : "",
    lensLine,
    "Weave today's concrete details (people, places, objects) with what was repressed, unsaid, or feared into surreal, associative first-person dream imagery (2-3 crisp sentences, grounded in their real life, never cliché fantasy).",
    "Return ONLY JSON: {\"dream\": string, \"interpretation\": string, \"archetypes\": [string], \"intensity\": 0.1-1.0, \"mood\": string}. Use intensity >= 0.8 ONLY for an acute nightmare or panic.",
  ].filter(Boolean).join("\n");
  const prompt = [
    dayResidue.length ? "Today's residue:\n- " + dayResidue.join("\n- ") : "Quiet day at home with little spoken.",
    memories.length ? "Deep memories & tensions:\n- " + memories.slice(0, 6).join("\n- ") : "",
  ].filter(Boolean).join("\n\n");
  const raw = await ask(system, prompt);
  return parseDreamReply(raw, archetypeNames);
}
