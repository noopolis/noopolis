// Which daily trip the Routine tab is editing inline: none, a new one or one of the agent's trips by id.
import * as React from "react";

export interface TripEditing { personId: string; tripId: string | null }

let editing: TripEditing | null = null;
const listeners = new Set<() => void>();
const tell = (): void => { for (const listener of listeners) listener(); };

export function openTripEditor(personId: string, tripId: string | null): void { editing = { personId, tripId }; tell(); }
export function closeTripEditor(): void { editing = null; tell(); }

export function useTripEditing(personId: string): TripEditing | null {
  const current = React.useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => editing);
  return current?.personId === personId ? current : null;
}
