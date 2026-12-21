// An inline building picker: a select over the places of this world, grouped, never free text and never a modal,
// so the profile and the group and agent panels can all offer the same choice.
import * as React from "react";
/** Anything with an id and a name: a group's building, a square, a park. */
export interface PlaceOption { id: string; name: string }
export interface PlaceGroup { label: string; places: readonly PlaceOption[] }

export interface PlacePickerProps {
  id: string;
  label: string;
  value: string | undefined;
  groups: PlaceGroup[];
  /** The first option, for "none" or "choose". Leave it out when a place must stay picked. */
  empty?: string;
  onPick: (id: string) => void;
}

export function PlacePicker({ id, label, value, groups, empty, onPick }: PlacePickerProps): React.JSX.Element {
  const shown = groups.filter((group) => group.places.length > 0);
  const options = (places: readonly PlaceOption[]): React.JSX.Element[] => places.map((place) => <option key={place.id} value={place.id}>{place.name}</option>);
  return (
    <select id={id} className="ds-inline" aria-label={label} value={value ?? ""} onChange={(event) => onPick(event.target.value)}>
      {empty !== undefined && <option value="">{empty}</option>}
      {shown.length === 1 ? options(shown[0]?.places ?? []) : shown.map((group) => <optgroup key={group.label} label={group.label}>{options(group.places)}</optgroup>)}
    </select>
  );
}
