import type { Account, Item, ItemSpec, PlaceSetup } from "@noopolis/model";
import type { PlaceKind } from "./society-bodies.ts";
import type { AgentState, Offer } from "./society-world-types.ts";

export interface ShopPlaceLike { id: string; name: string; kind: PlaceKind; label: string; setup: PlaceSetup }
export interface ShopWorldLike {
  withoutKitchen?(id:string):boolean;
  inSight?(id: string, other: string): boolean;
  sleeping?(id: string): boolean;
  pruneOffers?(): void;
  offers?: Offer[];
  state?: ReadonlyMap<string, unknown>;
  of(id: string): AgentState;
  nameOf(id: string): string;
  accounts: Map<string, Account>;
  record: readonly ({ kind: string } & Record<string, unknown>)[];
  newId(label: string): string;
  madeItem(spec: ItemSpec, id: string): Item;
  addItem(id: string, item: Item): void;
  log(kind: string, fields: Record<string, unknown>): void;
  notify(id: string, text: string): void;
}
export type ShopActed = (agent: string, text: string) => void;

export interface ShelfItem {
  id: string; category: string; brand: string; label: string; price: number; stock: number;
  /** How many fit on the shelf, and how many wait behind the shop. */
  room: number; back: number;
  limit?: number; movedFrom?: string; availableFromMinute?: number; note?: string;
}

export interface ShopSection { id: string; name: string; aliases: readonly string[]; xy: readonly [number, number]; items: ShelfItem[] }

export interface ShopHold { id: string; assignedTo?: string; forName: string; item: ShelfItem; note?: string; collected?: boolean }
export interface BasketItem { sectionId: string; item: ShelfItem; qty: number; reserved?: boolean; hold?: ShopHold }

export interface ShopFloor { reserves?: boolean; placeId: string; sections: ShopSection[]; holds: ShopHold[]; baskets: Map<string, BasketItem[]> }
