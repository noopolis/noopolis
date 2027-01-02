// Narration and room talk are read as life in the city. A line that breaks character by naming AI machinery or a
// simulation is dropped, while ordinary words ("my body aches", "radio program", "pharmacy assistant", "Peugeot model",
// "mechanical fault") pass through untouched.
const OFF_WORLD = /\b(?:npcs?|llms?|chatbots?|simulat\w*|algorithms?|mechanical\s+bod(?:y|ies)|(?:ai|language)\s+models?|ai\s+(?:agent|assistant|bot|system)s?|as\s+an?\s+(?:ai|agent|assistant|model|bot|program)|(?:i\s+am|i['’]m)\s+(?:an?\s+|your\s+)?(?:ai|agent|assistant|model|bot|program)|how\s+(?:can|may)\s+i\s+assist|programmed\s+to)\b/i;

/** The prompt rule that keeps a model's line in the world. */
export const IN_WORLD = "Write as life in the city, about people and places only. Never mention AI, LLMs, chatbots, NPCs, language models, algorithms, or simulations.";

/** The line, or null when it talks about the machinery instead of the city. */
export const inWorld = (line: string): string | null => (line && !OFF_WORLD.test(line) ? line : null);
