// The World builder's places and daily life: optional facilities and the routines each one enables.
import * as React from "react";
import type { ActivityChoices, ActivitySettings, CityFacilities, Facility, FacilityChoices, WorldActivity } from "../../simulation/world/index.ts";

interface FacilityOption {
  id: Facility; label: string; place: string; activity: WorldActivity; routine: string; fallback: string;
  without?: WorldActivity; alternative?: string;
}

const facilities: FacilityOption[] = [
  { id: "school", label: "School", place: "Place a school", activity: "schoolEscorts", routine: "Walk children to school",
    without: "homeLessons", fallback: "Without a school, children stay home.", alternative: "Teach children at home in the morning" },
  { id: "park", label: "Park", place: "Place a park", activity: "parkBreaks", routine: "Take lunch breaks in the park",
    fallback: "Without a park, lunch stays at work." },
  { id: "restaurant", label: "Restaurant", place: "Place a restaurant", activity: "restaurantMeals",
    routine: "Lunch with colleagues and family dinners out", fallback: "Without a restaurant, meals stay at home or work." },
  { id: "mall", label: "Mall", place: "Place a mall", activity: "mallVisits", routine: "Afternoon strolls at the mall",
    fallback: "Without a mall, afternoons stay at home." },
];

export interface WorldDailyLifeProps {
  installed: CityFacilities;
  additions: FacilityChoices;
  settings: ActivitySettings;
  choices: ActivityChoices;
  onPlace(id: Facility, activity: WorldActivity, enabled: boolean): void;
  onRoutine(activity: WorldActivity, enabled: boolean): void;
}

// Each place is an optional plug. Without it the plain routine applies, with its own optional variant.
export function WorldDailyLife({ installed, additions, settings, choices, onPlace, onRoutine }: WorldDailyLifeProps): React.JSX.Element | null {
  if (!settings.supported) return null;
  const toggle = (activity: WorldActivity): React.JSX.Element => <input type="checkbox" checked={choices[activity] ?? settings[activity]}
    onChange={e => onRoutine(activity, e.target.checked)} />;
  return <details className="builder-life"><summary>Places and daily life</summary>
    {facilities.map(({ id, label, place, activity, routine, without, fallback, alternative }) => {
      const present = installed[id] || additions[id];
      return <div className="builder-facility" key={id}>
        {installed[id] ? <strong>{label} in this world</strong> :
          <label><input type="checkbox" checked={!!additions[id]} onChange={e => onPlace(id, activity, e.target.checked)} />{place}</label>}
        {present ? <label>{toggle(activity)}{routine}</label> : <small>{fallback}</small>}
        {!present && without && <label>{toggle(without)}{alternative}</label>}
      </div>;
    })}
  </details>;
}
