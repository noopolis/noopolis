// The World builder's places and daily life: optional facilities and the routines each one enables.
import { Card } from "@noopolis/ui/react";
import * as React from "react";
import type { ActivityChoices, ActivitySettings, CityFacilities, Facility, FacilityChoices, WorldActivity } from "../../simulation/world/index.ts";

interface FacilityOption {
  id: Facility;
  label: string;
  place: string;
  activity: WorldActivity;
  routine: string;
  fallback: string;
  without?: WorldActivity;
  alternative?: string;
}

const facilities: FacilityOption[] = [
  {
    id: "school",
    label: "School",
    place: "Place a school",
    activity: "schoolEscorts",
    routine: "Walk children to school",
    without: "homeLessons",
    fallback: "Without a school, children stay home.",
    alternative: "Teach children at home in the morning",
  },
  {
    id: "park",
    label: "Park",
    place: "Place a park",
    activity: "parkBreaks",
    routine: "Take lunch breaks in the park",
    fallback: "Without a park, lunch stays at work.",
  },
  {
    id: "restaurant",
    label: "Restaurant",
    place: "Place a restaurant",
    activity: "restaurantMeals",
    routine: "Lunch with colleagues and family dinners out",
    fallback: "Without a restaurant, meals stay at home or work.",
  },
  {
    id: "mall",
    label: "Mall",
    place: "Place a mall",
    activity: "mallVisits",
    routine: "Afternoon strolls at the mall",
    fallback: "Without a mall, afternoons stay at home.",
  },
  {
    id: "cafe",
    label: "Cafe",
    place: "Place a cafe",
    activity: "cafeVisits",
    routine: "Coffee and social hangouts",
    fallback: "Without a cafe, coffee breaks stay at home.",
  },
  {
    id: "cinema",
    label: "Cinema",
    place: "Place a cinema",
    activity: "cinemaEvenings",
    routine: "Evening screenings at the cinema",
    fallback: "Without a cinema, evenings stay at home.",
  },
  {
    id: "gym",
    label: "Gym",
    place: "Place a gym",
    activity: "gymWorkouts",
    routine: "Morning and evening workouts",
    fallback: "Without a gym, residents skip workouts.",
  },
  {
    id: "clinic",
    label: "Clinic",
    place: "Place a clinic",
    activity: "clinicCheckups",
    routine: "Daytime health checkups",
    fallback: "Without a clinic, health visits are skipped.",
  },
  {
    id: "grocery",
    label: "Grocery",
    place: "Place a grocery",
    activity: "groceryErrands",
    routine: "Daily grocery errands",
    fallback: "Without a grocery, daily errands are skipped.",
  },
];

export interface WorldDailyLifeProps {
  installed: CityFacilities;
  additions: FacilityChoices;
  settings: ActivitySettings;
  choices: ActivityChoices;
  section: "places" | "routines";
  onPlace(id: Facility, activity: WorldActivity, enabled: boolean): void;
  onRoutine(activity: WorldActivity, enabled: boolean): void;
}

export function WorldDailyLife({
  installed,
  additions,
  settings,
  choices,
  section,
  onPlace,
  onRoutine,
}: WorldDailyLifeProps): React.JSX.Element | null {
  if (!settings.supported) return null;

  if (section === "places") {
    return (
      <section className="wb-section" aria-label="Neighborhood places">
        <div className="activity-section-head">
          <h3 className="t-caption activity-section-title">Neighborhood places</h3>
          <span className="activity-count">
            {facilities.filter((f) => installed[f.id] || additions[f.id]).length}/{facilities.length}
          </span>
        </div>
        <div className="wb-card-list">
          {facilities.map(({ id, label, place, activity, fallback }) => {
            const isInstalled = !!installed[id];
            const isAdded = !!additions[id];
            return (
              <Card key={id}><div className="wb-option-body">
                {isInstalled ? (
                  <div className="wb-option-head">
                    <strong>{label}</strong>
                    <span className="activity-system-state is-on">In world</span>
                  </div>
                ) : (
                  <label className="wb-check-row">
                    <input
                      type="checkbox"
                      checked={isAdded}
                      onChange={(e) => onPlace(id, activity, e.target.checked)}
                    />
                    <span>{place}</span>
                  </label>
                )}
                {!isInstalled && !isAdded && <small>{fallback}</small>}
              </div></Card>
            );
          })}
        </div>
      </section>
    );
  }

  const toggle = (activity: WorldActivity): React.JSX.Element => (
    <input
      type="checkbox"
      checked={choices[activity] ?? settings[activity]}
      onChange={(e) => onRoutine(activity, e.target.checked)}
    />
  );

  return (
    <section className="wb-section" aria-label="Daily routines">
      <div className="activity-section-head">
        <h3 className="t-caption activity-section-title">Place routines</h3>
      </div>
      <div className="wb-card-list">
        {facilities.map(({ id, label, activity, routine, without, fallback, alternative }) => {
          const present = installed[id] || additions[id];
          return (
            <Card key={id}><div className="wb-option-body">
              <div className="wb-option-head">
                <strong>{label}</strong>
                <span className={"activity-system-state" + (present ? " is-on" : "")}>
                  {present ? "Ready" : "Not placed"}
                </span>
              </div>
              {present ? (
                <label className="wb-check-row">
                  {toggle(activity)}
                  <span>{routine}</span>
                </label>
              ) : (
                <small>{fallback}</small>
              )}
              {!present && without && (
                <label className="wb-check-row">
                  {toggle(without)}
                  <span>{alternative}</span>
                </label>
              )}
            </div></Card>
          );
        })}
      </div>
    </section>
  );
}
