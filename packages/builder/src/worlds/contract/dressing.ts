// A skin's words for an engine. Engines say "province" or "cart" through these helpers instead of
// naming a skin, so a new costume needs a registry entry and no engine code.
import { transportKindIds, type SkinDefinition, type TransportKindId } from "@noopolis/model";
import type { WorldDressing } from "./world-engine.ts";

export const plainDressing: WorldDressing = Object.freeze({ skin: "", artSet: "", vocabulary: {}, transport: {}, networks: {}, furniture: {}, places: {} });

export function dressingOf(skin: Pick<SkinDefinition, "id" | "artSet" | "vocabulary" | "transport" | "networks" | "furniture" | "places" | "characters"> | undefined): WorldDressing {
  if (!skin) return plainDressing;
  return Object.freeze({ skin: skin.id, artSet: skin.artSet, vocabulary: skin.vocabulary, transport: skin.transport, networks: skin.networks,
    furniture: skin.furniture, places: skin.places, ...(skin.characters && { characters: skin.characters }) });
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

// The skin's word for a concept (district, team, car), or the plain word.
export function word(dressing: WorldDressing, concept: string, plain = concept): string {
  return dressing.vocabulary[concept] ?? plain;
}

// The session spells a private car "drive". Other modes ("rail" trains) keep their own names.
const modeKinds: Readonly<Record<string, TransportKindId>> = { drive: "car" };
const isKind = (id: string): id is TransportKindId => (transportKindIds as readonly string[]).includes(id);

export function transportKindOf(mode: string): TransportKindId | undefined {
  const kind = modeKinds[mode] ?? mode;
  return isKind(kind) ? kind : undefined;
}

// The display name of a travel mode in this skin: "Roman boat" for a boat, "Cart" for a cart.
export function transportName(dressing: WorldDressing, mode: string): string {
  const kind = transportKindOf(mode);
  const dressed = kind && dressing.transport[kind]?.name;
  if (dressed) return dressed;
  return capital(kind && dressing.vocabulary[kind] ? dressing.vocabulary[kind] : kind ?? mode);
}
