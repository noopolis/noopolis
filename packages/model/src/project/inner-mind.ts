// A person's inner mind: parts that argue privately before the person says one line aloud. Parts have no bodies,
// no runtime and no place in the world; they live in the person's mind settings (`person.mind.parts`) and think on
// the person's one model. The Jungian presets are the starting casts a profile offers.
import type { Person } from "./schema.ts";

export interface MindPart { id: string; name: string; voice: string }

/** Which contrasexual part a Jungian cast carries: the Anima in a man's psyche, the Animus in a woman's. */
export type JungianPole = "anima" | "animus";

/** The most parts one mind holds: each costs a model call before every line. */
export const MAX_MIND_PARTS = 7;

const JUNGIAN: Record<string, Omit<MindPart, "id">> = {
  persona: { name: "Persona", voice: "The face shown to others. Wants to keep things smooth, polite and presentable." },
  ego: { name: "Ego", voice: "The everyday I. Weighs what is practical right now and wants to stay in control." },
  shadow: { name: "Shadow", voice: "What is hidden and denied. Names the fear, resentment or secret the others avoid." },
  self: { name: "Self", voice: "The whole person. Looks for the honest answer that holds the others together." },
  anima: { name: "Anima", voice: "The inner feminine. Feels what the other person needs and wants closeness." },
  animus: { name: "Animus", voice: "The inner masculine. Wants a clear stand, firm words and a decision." },
};

/** The Jungian cast: Persona, Ego, Shadow, Self, and the Anima or the Animus. */
export function jungianParts(pole: JungianPole): MindPart[] {
  return ["persona", "ego", "shadow", "self", pole].map((id) => ({ id, ...JUNGIAN[id] ?? { name: id, voice: "" } }));
}

/** Whether a stored list is inner parts a mind can hold: named, with unique ids and a voice each, at most MAX_MIND_PARTS. */
export function validMindParts(value: unknown): value is MindPart[] {
  if (!Array.isArray(value) || value.length > MAX_MIND_PARTS) return false;
  const ids = new Set<string>();
  for (const part of value as unknown[]) {
    if (!part || typeof part !== "object") return false;
    const { id, name, voice } = part as Record<string, unknown>;
    if (typeof id !== "string" || !id || ids.has(id) || typeof name !== "string" || !name.trim() || typeof voice !== "string" || voice.length > 4000) return false;
    ids.add(id);
  }
  return true;
}

/** A person's inner parts, none when its mind is one voice. */
export const innerParts = (person: Pick<Person, "mind">): readonly MindPart[] => person.mind?.parts ?? [];

/** A part id not yet taken in `parts`, from its name. */
export function partId(name: string, parts: readonly MindPart[]): string {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "part";
  let id = base;
  for (let n = 2; parts.some((part) => part.id === id); n += 1) id = base + "-" + n;
  return id;
}

/** Sets a person's inner parts; none (or an empty list) makes its mind one voice again and drops the parts' model. */
export function setInnerParts(person: Person, parts: readonly MindPart[] | undefined): void {
  const kept = (parts ?? []).slice(0, MAX_MIND_PARTS).map((part) => ({ id: part.id, name: part.name.trim() || part.id, voice: part.voice }));
  const next = { ...person.mind };
  delete next.parts;
  if (kept.length) next.parts = kept;
  else delete next.model;
  if (Object.keys(next).length) person.mind = next;
  else delete person.mind;
}

/** The model a mechanical body's parts think on, as "provider/model"; unset means the first chat model set up. */
export function setInnerModel(person: Person, ref: string | undefined): void {
  if (!person.mind?.parts?.length) return;
  if (ref) person.mind.model = ref;
  else delete person.mind.model;
}
