// The configured providers as React state, kept in step with Settings > Providers in every open view.
import * as React from "react";
import { onProvidersChange, readProviders, type ProvidersState } from "../shared/index.ts";

export function useProviders(): ProvidersState {
  const [state, setState] = React.useState(readProviders);
  React.useEffect(() => onProvidersChange(() => setState(readProviders())), []);
  return state;
}
