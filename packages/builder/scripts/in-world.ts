// Narration and room talk are read as life in the city. A line that names the machinery behind it (bodies, models,
// agents, simulations) breaks that, so it is dropped rather than shown.
const OFF_WORLD = /\b(mechanical|bod(?:y|ies)|npcs?|agents?|models?|llms?|ai|bots?|chatbots?|simulat\w*|seeded|algorithms?|programm?(?:ed|ing)?|assist(?:ant|ance)?)\b/i;

/** The prompt rule that keeps a model's line in the world. */
export const IN_WORLD = "Write as life in the city, about people and places only. Never mention bodies, agents, models, programs, simulations or assistants.";

/** The line, or null when it talks about the machinery instead of the city. */
export const inWorld = (line: string): string | null => (line && !OFF_WORLD.test(line) ? line : null);
