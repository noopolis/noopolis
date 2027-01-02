// How a person's private thinking is framed. A cognitive style is drawn from the profile (age, role, story), the same
// for the same seed; a psyche lens then words the person's reflection and dreams. A lens shapes private prompts only, in
// everyday words, so its theory never reaches what the person says aloud.
import { hash, type AgentMindSpec } from "./society-bodies.ts";

export type PsycheLens = "none" | "jungian" | "bdi" | "ifs" | "big5";

/** The five broad traits, each 0..1 with 0.5 as the ordinary middle. */
export interface OceanProfile { openness: number; conscientiousness: number; extraversion: number; agreeableness: number; neuroticism: number }

export interface CognitiveStyle {
  /** 0..1: how readily the person stops to think something over. */
  reflectionBias: number;
  /** 0..1: how readily the person acts on the first thing that comes to mind. */
  impulsivity: number;
  /** 0..1: how hard strain lands. */
  stressSensitivity: number;
  ocean: OceanProfile;
}

export interface PsychePlugin {
  id: PsycheLens;
  /** A short addition to the static system prompt; "" adds nothing. */
  systemHint(spec: AgentMindSpec, style: CognitiveStyle): string;
  /** How the person thinks something over in private. */
  deliberateInstruction(spec: AgentMindSpec, style: CognitiveStyle): string;
  /** What a dream makes of the day. */
  dreamFraming(spec: AgentMindSpec): string;
}

const CHILD_AGE = 13;
const ADULT_AGE = 20;
const SENIOR_AGE = 65;

const REFLECTIVE_ROLE = /\b(?:analyst|accountant|bookkeeper|teacher|professor|translator|editor|librarian|researcher|scientist|engineer|lawyer|architect|writer|doctor|pharmacist)\b/i;
const CAREFUL_ROLE = /\b(?:accountant|bookkeeper|teacher|translator|editor|librarian|lawyer|doctor|nurse|pharmacist|seamstress|baker)\b/i;
const CREATIVE_ROLE = /\b(?:artist|musician|writer|chef|designer|actor|dancer|photographer|sound|translator)\b/i;
const OUTGOING_ROLE = /\b(?:bartender|barista|waiter|waitress|cashier|shopkeeper|host|salesperson|actor|teacher|hairdresser)\b/i;
const REFLECTIVE_STORY = /\b(?:thoughtful|careful|cautious|methodical|analytical|reflective|precise|patient|curious)\b/i;
const IMPULSIVE_STORY = /\b(?:impulsive|reckless|restless|hot-headed|hotheaded|short-tempered|spontaneous|blurts?)\b/i;
const ANXIOUS_STORY = /\b(?:anxious|anxiety|worr(?:y|ies|ied)|stress(?:ed)?|nervous|afraid|scared|fearful|insomnia|panic|overwhelmed|ashamed|on edge)\b/i;
const WARM_STORY = /\b(?:warm|kind|gentle|generous|caring|friendly|affectionate)\b/i;

/** Within 0..1, to three decimals so a style prints and compares cleanly. */
const unit = (value: number): number => Math.round(Math.max(0, Math.min(1, value)) * 1000) / 1000;

/** The person's cognitive style from age, role and profile text, plus a small seeded difference between people. */
export function deriveCognitiveStyle(spec: Pick<AgentMindSpec, "id" | "role" | "story" | "soul" | "age">, seed: string): CognitiveStyle {
  const role = spec.role ?? "", text = (spec.story ?? "") + " " + (spec.soul ?? "");
  const when = (test: boolean, amount: number): number => (test ? amount : 0);
  // Up to 0.08 either way.
  const varied = (trait: string): number => ((hash(seed + "/" + spec.id + "/style/" + trait) % 1001) / 1000 - 0.5) * 0.16;
  const child = spec.age !== undefined && spec.age < CHILD_AGE;
  const teen = spec.age !== undefined && !child && spec.age < ADULT_AGE;
  const senior = spec.age !== undefined && spec.age >= SENIOR_AGE;
  const anxious = ANXIOUS_STORY.test(text), hasty = IMPULSIVE_STORY.test(text), measured = REFLECTIVE_STORY.test(text);

  const neuroticism = unit(0.4 + when(anxious, 0.28) + when(teen, 0.08) - when(senior, 0.05) + varied("neuroticism"));
  const conscientiousness = unit(0.5 + when(CAREFUL_ROLE.test(role), 0.2) + when(measured, 0.1) - when(hasty, 0.15) - when(child, 0.18) - when(teen, 0.08) + varied("conscientiousness"));
  return {
    reflectionBias: unit(0.5 + when(REFLECTIVE_ROLE.test(role), 0.2) + when(measured, 0.12) + when(senior, 0.06) - when(hasty, 0.15) - when(child, 0.28) - when(teen, 0.1) + varied("reflection")),
    impulsivity: unit(0.4 + when(child, 0.32) + when(teen, 0.16) + when(hasty, 0.22) - when(REFLECTIVE_ROLE.test(role), 0.1) - when(measured, 0.1) - when(senior, 0.1) + varied("impulsivity")),
    stressSensitivity: unit(0.2 + neuroticism * 0.55 + when(child, 0.08) + varied("stress")),
    ocean: {
      openness: unit(0.5 + when(CREATIVE_ROLE.test(role), 0.18) + when(child, 0.12) + varied("openness")),
      conscientiousness,
      extraversion: unit(0.5 + when(OUTGOING_ROLE.test(role), 0.15) + when(child, 0.08) + varied("extraversion")),
      agreeableness: unit(0.52 + when(WARM_STORY.test(text), 0.18) - when(hasty, 0.08) + varied("agreeableness")),
      neuroticism,
    },
  };
}

/** How this person tends to think, for the start of a private reflection. */
const pace = (style: CognitiveStyle): string =>
  style.impulsivity >= 0.62 ? "Your first feeling comes fast; notice it before you act on it."
    : style.reflectionBias >= 0.62 ? "You like to turn things over, but come to a decision."
      : "Think it over briefly, the way you would on an ordinary day.";

/** The person's own inner tensions by what they say, without naming the parts. */
const tensions = (spec: AgentMindSpec): string =>
  spec.parts?.length ? " Pulls you know in yourself: " + spec.parts.map((part) => part.voice.trim()).join(" ") : "";

const PLAIN_DREAM = "Let bits of the day (people, places, objects, half-finished talk) run together loosely, as ordinary dreams do. No hidden meaning is needed.";

const HIGH = 0.62, LOW = 0.38;
const TRAITS: readonly (readonly [keyof OceanProfile, string, string])[] = [
  ["openness", "curious about new things", "happiest with what you already know"],
  ["conscientiousness", "organised and good at finishing what you start", "loose with plans and tidiness"],
  ["extraversion", "livelier with people around", "quieter and glad of time alone"],
  ["agreeableness", "quick to give way and keep the peace", "blunt when you disagree"],
  ["neuroticism", "quick to worry", "hard to rattle"],
];

/** The traits that stand out, in everyday words; the middling ones go unsaid. */
const standout = (ocean: OceanProfile): string =>
  TRAITS.flatMap(([trait, high, low]) => (ocean[trait] >= HIGH ? [high] : ocean[trait] <= LOW ? [low] : [])).join("; ");

const none: PsychePlugin = {
  id: "none",
  systemHint: () => "",
  deliberateInstruction: (_spec, style) => pace(style) + " What just happened, what matters about it to you, and what will you do next?",
  dreamFraming: () => PLAIN_DREAM,
};

const jungian: PsychePlugin = {
  id: "jungian",
  systemHint: () => "You show people one side of yourself and keep another back; what you avoid can show in a small slip or a change of tone.",
  deliberateInstruction: (spec, style) => pace(style) + tensions(spec)
    + " What are you showing people right now, and what would you rather not admit? Is something you dislike in them also true of you? Settle on one honest, ordinary next step.",
  dreamFraming: (spec) => "Let what was hidden or avoided today return as symbols: a familiar face, room or object that stands for more than itself."
    + (spec.parts?.length ? " Archetypes at work: " + spec.parts.map((part) => part.name + " (" + part.voice + ")").join("; ") + "."
      : " Archetypes at work: the face shown to others, and the shadow of what went unsaid.")
    + " Keep every image rooted in this person's real life.",
};

const bdi: PsychePlugin = {
  id: "bdi",
  systemHint: () => "You act on what you believe is true and what you want most today; when the facts change, so do your plans.",
  deliberateInstruction: (_spec, style) => pace(style) + " Think from first principles:"
    + " (1) What do you know for certain because you saw or heard it, and what are you only assuming?"
    + " (2) What evidence goes against your assumption, and what else could explain it?"
    + " (3) What do you want most here, underneath habit and what others expect?"
    + " (4) Compare two concrete things you could do next and the likely consequence of each, for you and for the others."
    + " Only then choose one. Change a belief or a plan only if the evidence supports it; if it does not, keep it and say what you would need to find out.",
  dreamFraming: () => "Let the problem left unsolved today replay with its facts changed: a plan that keeps failing, a belief that turns out wrong, a choice made the other way.",
};

const ifs: PsychePlugin = {
  id: "ifs",
  systemHint: () => "You can feel two ways about the same thing; when something hurts, your first reaction is often to cover it.",
  deliberateInstruction: (spec, style) => pace(style) + tensions(spec)
    + " Which feeling is loudest, and what is it trying to protect you from? What softer feeling sits underneath it? Hear both without letting either take over, then choose calmly what to do.",
  dreamFraming: () => "Let competing feelings take concrete shape in ordinary rooms and familiar people: a guarded impulse that keeps busy, shuts doors, or snaps back, and a quieter hurt or younger memory waiting to be noticed. Vary the mood and intensity honestly with what happened; never use therapy or psychology jargon.",
};

const big5: PsychePlugin = {
  id: "big5",
  systemHint: (_spec, style) => {
    const traits = standout(style.ocean);
    return traits ? "By temperament you are " + traits + ". This is a leaning, not a rule." : "";
  },
  deliberateInstruction: (_spec, style) => {
    const traits = standout(style.ocean);
    return pace(style) + (traits ? " By temperament you are " + traits + "." : "")
      + " What is your usual reaction here, does it fit this moment, and what will you do next?";
  },
  dreamFraming: () => PLAIN_DREAM,
};

const PLUGINS: Readonly<Record<PsycheLens, PsychePlugin>> = { none, jungian, bdi, ifs, big5 };

export const getPsychePlugin = (lens: PsycheLens): PsychePlugin => PLUGINS[lens];
