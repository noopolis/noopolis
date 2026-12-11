// Today's weather for a scene on a real city's map: the conditions observed now over the city, asked of Open-Meteo
// with only the city's public coordinates, held as the forecast with the simulated one kept for when it is turned
// off. Nothing is asked unless the person turns it on; without a connection the simulated weather stays.
// docs/weather.md, "Today's weather".
import { normalizeForecast, openMeteoUrl, todayFromOpenMeteo, type Forecast, type Society } from "@noopolis/model";
import { cityCoordinates } from "../../worlds/contract/index.ts";

const ASK_MS = 8000;

export const hasTodayWeather = (project: Society): boolean => !!cityCoordinates(project);

// The forecast that holds today's observation, keeping `fallback` (a simulated forecast) to return to. Throws when the
// scene is off a real map, the service cannot be reached or answers without an observation.
export async function todayForecast(project: Society, fallback: Forecast | null, ask: typeof fetch = fetch): Promise<Forecast> {
  const at = cityCoordinates(project);
  if (!at) throw Error("Today's weather needs a scene on a real city's map.");
  const response = await ask(openMeteoUrl(at[0], at[1]), { signal: AbortSignal.timeout(ASK_MS) });
  if (!response.ok) throw Error("The weather service answered " + response.status + ".");
  const observed = todayFromOpenMeteo(await response.json());
  if (!observed) throw Error("The weather service sent no current conditions.");
  return normalizeForecast({ mode: "today", observed, ...(fallback && fallback.mode !== "today" && { fallback }) });
}
