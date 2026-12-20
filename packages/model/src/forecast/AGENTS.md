# src/forecast

Two ways to forecast a day's rain from ground readings, and how to judge them. Data and pure functions only: the
builder's weather office pages feed them the run's own weather, the tests feed them real station records.

| File | Holds |
|---|---|
| `observations.ts` | `WeatherObservation` (one reading), `fromRunWeather` (a run's sample: wind level of 14 m/s, direction blowing toward, rain level), `readKnmiHourly` (a KNMI hourly station file, UT hours moved to Amsterdam time). |
| `solar.ts` | Sunrise and sunset in UT for real station days. A run reads them from its own daylight. |
| `ancient-method.ts` | Wind vane and sky log at sunrise and noon, read by fixed North Sea weather lore: words, no probability. |
| `modern-method.ts` | The 11:00 bulletin: chance of rain for each hour 11:00 to 16:00 from the latest readings at or before 10:45 and 07:45, one logistic model per hour (`modern-coefficients.json`). |
| `verification.ts` | First rain after the issue, each hour wet or dry, a day's verdict, and skill over many days (Brier score against climatology, how often each ancient call came true). |
| `knmi-240-2025.csv` | Real readings for tests: KNMI station 240 (Schiphol), 2025, local 04:00 to 21:00, in the station's units. |

## Rules

- No reading, no forecast: a method throws when its readings are missing. Nothing is filled in.
- The modern method reads nothing after 10:45; a test changes every later reading and gets the same bulletin.
- `modern-coefficients.json` is written only by `node scripts/fit-modern-forecast.ts <folder> --write`, from KNMI
  hourly files (`uurgeg_240_2011-2020.zip`, `uurgeg_240_2021-2030.zip` at cdn.knmi.nl). It trains on 2011 to 2022,
  holds out 2023 onward and keeps the held-out scores, with a negative control (another day's readings), in
  `evidence`. Never edit it by hand.
- Data: KNMI (Royal Netherlands Meteorological Institute) open data, credited wherever the evidence is shown.
