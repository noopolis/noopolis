# Weather

A city's weather is drawn by a stochastic weather generator in the spirit of WGEN (Richardson, 1981) and
LARS-WG (Semenov and Barrow, 1997), written as plain Simfile content
(`packages/model/src/project/weather-generator.ts`). Simfile supplies the mechanics it needs: a `markov`
generator kind for the regime chain and `normal` and `exponential` draws whose parameters may be expressions.
Every draw comes from the run seed, so the same seed replays the same weather.

## The model

- **Regimes.** A Markov chain moves between fair, overcast, frontal and showery weather. Transition rates are per
  hour and scale with the tick, so a 5 s city tick and a 15 minute test tick draw the same climate. A world opens
  in the fair regime with its sky already at fair cover for the opening hour, so the first look is clear.
- **Seasons.** Every monthly table is turned into a two-harmonic seasonal curve, as WGEN does.
- **Fronts.** A front arrives at a seasonal rate with a seeded speed, duration, core rain rate and heading. Its rain
  band sweeps across the world; a cloud shield runs ahead of the leading edge, so the sky thickens before the rain.
- **Showers.** Up to four shower cells live in a 40 km square around the city, drifting with the steering wind,
  growing and decaying over their life. They spawn in showery weather, a little in frontal weather, and on summer
  afternoons in fair weather.
- **Drizzle** falls lightly and intermittently under an overcast regime.
- **Temperature** is the seasonal mean, a day-to-day anomaly (AR(1), 36 h) and a diurnal cycle peaking at 15:00
  that cloud damps. **Humidity** mirrors the cycle. **Wind** relaxes toward a regime and afternoon target with
  noise; gusts follow speed, showers and rain. **Wind direction** follows a slowly wandering large-scale flow around
  the prevailing direction, backed ahead of fronts and veered behind them.
- **Fog** forms on calm, clearish nights at a seasonal rate and lifts with the morning, wind or rain.

`weather-field.ts` gives the rain and cloud cover at any point from the front and the cells, so the view draws rain
where it falls. The Simfile variables give the same values at the world's centre for agents. Agents still read the
six levels through the weather tool; reacting to temperature, fog or the coming front is left for a later pass. [weather-addon.md](weather-addon.md) designs that
pass: agents sense and measure the weather instead of reading it, and react to what they know.

## Amsterdam calibration

Source: KNMI daily station series, Schiphol (station 240), 1991 to 2020
(`https://cdn.knmi.nl/knmi/map/page/klimatologie/gegevens/daggegevens/etmgeg_240.zip`), summarised per calendar
month: TG (mean temperature), TX minus TN (daily range), RH at least 0.1 mm (rain day) and its sum, DR (hours of
rain), VVN under 1 km (fog day), FG (mean wind), UG (humidity), DDVEC (vector-mean wind direction). De Bilt
(station 260) is the inland cross-check.

| Month | T (C) | Range (C) | Rain days | Rain (mm) | Rain hours | Fog days | Wind (m/s) | Humidity (%) |
|---|---|---|---|---|---|---|---|---|
| Jan | 3.8 | 5.0 | 18.0 | 66.5 | 69.9 | 5.0 | 6.0 | 87.3 |
| Feb | 4.1 | 5.9 | 16.0 | 54.7 | 61.7 | 4.4 | 5.8 | 84.9 |
| Mar | 6.5 | 7.4 | 14.7 | 51.8 | 51.9 | 3.3 | 5.5 | 81.0 |
| Apr | 9.8 | 9.1 | 12.9 | 39.6 | 39.3 | 2.0 | 4.8 | 75.6 |
| May | 13.3 | 9.2 | 12.8 | 53.9 | 41.3 | 1.0 | 4.7 | 74.5 |
| Jun | 16.0 | 9.0 | 13.3 | 64.8 | 39.8 | 1.2 | 4.5 | 76.3 |
| Jul | 18.1 | 9.0 | 15.0 | 82.3 | 42.2 | 1.4 | 4.4 | 77.2 |
| Aug | 18.0 | 9.1 | 15.5 | 98.6 | 43.1 | 2.0 | 4.2 | 78.3 |
| Sep | 15.1 | 8.2 | 15.4 | 84.4 | 52.2 | 3.1 | 4.3 | 81.8 |
| Oct | 11.3 | 7.0 | 17.1 | 86.8 | 64.2 | 3.5 | 4.9 | 84.9 |
| Nov | 7.4 | 5.6 | 19.1 | 85.3 | 73.7 | 4.4 | 5.1 | 88.4 |
| Dec | 4.6 | 5.0 | 19.2 | 81.7 | 78.6 | 5.5 | 5.6 | 88.5 |
| Year | 10.7 | | 189 | 850 | 658 | 37 | | |

Wind direction, share of days by DDVEC: N 7.3, NE 11.1, E 9.2, SE 7.9, S 14.2, SW 23.3, W 16.2, NW 10.8 percent
(De Bilt: SW 25.8). De Bilt's annual rain is 855 mm.

Temperature, humidity and wind tables drive the generator directly. The diurnal span and the model rates (fronts
per day, band hours and rate, cells per hour and peak rate, convection, drizzle and fog onset) were fitted by
iterating ten-year simulations against the table above, with each month's correction smoothed through the same
two-harmonic curve, then frozen in `packages/model/src/project/weather-climate.ts`.

## Validation

`packages/builder/src/simulation/world/climate-weather.test.ts` runs the Amsterdam preset through the bundled
Simfile engine. A simulated stretch may depart from the normals by k of its own standard deviations: the observed
year-to-year deviation (same series) over the square root of the years, k = 2 for one year and 2.5 for a decade,
with small floors for the seasonal curves' own misfit (temperature 0.6 C, range 0.5 C, rain days 2, humidity 2
points, wind 0.3 m/s). Months are checked for temperature, range, rain days, wind and humidity; the year for mean
temperature, rain days, rain, rain hours and fog days; each season for rain; and the prevailing wind sector.

A ten-year run on a fresh seed gives 193 rain days (189 observed), 855 mm (850), 632 rain hours (658), 35 fog days
(37), monthly mean temperatures within 0.9 C and an annual mean of 10.6 C (10.7). Wind comes from S, SW or W on
51 percent of days (54); the model has too few north-easterly days (6 against 11 percent). A three-year run at one-minute ticks gives 192 rain days, 920 mm
and 602 rain hours, the same climate within sampling noise.

The temperate preset is a stylised mid-latitude city, drier and more continental than Amsterdam, built from the
Amsterdam rates; it is not calibrated to a station.
