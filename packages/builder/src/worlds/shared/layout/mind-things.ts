// Things that lie about in the homes, as the world of those who decide alone says. Looks only.
export interface LooseThing { item: string; spot?: string }

const lying = new Map<string, readonly LooseThing[]>();
const none: readonly LooseThing[] = [];
export const noteThings = (place: string, things: readonly LooseThing[]): void => { lying.set(place, things); };
export const thingsAt = (place: string): readonly LooseThing[] => lying.get(place) ?? none;
export const clearThings = (): void => lying.clear();
