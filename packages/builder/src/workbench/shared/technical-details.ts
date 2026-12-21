// Whether this browser shows simulation internals (ticks, engine and file names). Off by default: newcomers see
// times, days and plain names; Settings > General turns the details on.
import * as React from "react";
import { onPreferencesChange, readPreferences } from "../../worlds/contract/index.ts";

/** The live "Show technical details" preference. */
export function useTechnicalDetails(): boolean {
  const [on, setOn] = React.useState(() => readPreferences().showTechnical);
  React.useEffect(() => onPreferencesChange((prefs) => setOn(prefs.showTechnical)), []);
  return on;
}
