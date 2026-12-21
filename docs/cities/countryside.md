# Ground beyond the built maps

The Rome and Athens bakes read the corresponding `*-countryside.json` survey beside each generator.
Each grid spans 14.4 km square around the same map origin. It has 201 by 201 posts at 72 m.
Elevation is rounded to metres above the city datum. River polygons use scene units (2.4 m).

This **unbuilt countryside** shows modern relief. It makes no claim that these districts were empty.
No extra buildings, roads or routes enter the model. Ground colours suggest vegetation by elevation.
The city keeps its detailed relief, with a transition over 216 m outside its bounds.
At extreme angles the distant edge fades to a plain beyond the survey. That extension has no survey detail.
Small flat maps without a survey use plain unbuilt ground. Pompeii retains its own regional data.

## Rome

[Regione Lazio CTRN 2002-2003, DTM 5 m DXF](https://dati.lazio.it/en/dataset/carta-tecnica-regionale-2002-2003-5k-roma),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The mosaic covers sheet 374, elements
012, 022-023, 032-033, 051-052, 061-064, 071-074, 091-092, 101-104, 111-114, 131-132, 141-144, 151-152 and 153-154.
Use the [city registration and 6 m datum](rome/terrain.md). Resample bilinearly at 5 m, then smooth
with a Gaussian of sigma 20 m before sampling the regional grid.

The Tiber follows the largest connected channel below 9 m above sea level, with gaps closed over six
5 m cells. Simplify the outer bank to 9 m and set the bed and a 35 m margin to river level.
The detailed city supplies the island. Modern embankments are a proxy. The low tributary near the
northern limit stops where it rises above the threshold. No ancient shoreline is inferred.
SITAR heights were excluded because of the share-alike terms. Roof heights made GLO-30 unsuitable for Rome.

## Athens

[Copernicus GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM),
tiles N37 E023 and N38 E023. The surface includes modern roofs. Apply a 3 by 3 opening, then Gaussian
smoothing (sigma 0.8 pixels) and bilinear sampling. Subtract the [44 m datum](athens/topography.md).
Sea shading uses the modern zero contour. FABDEM was excluded because it restricts commercial reuse.

produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.

The Ilissos follows © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
(ODbL), ways 144382015, 395596983, 395596982, 144382014, 891110496 and 174673970.
The bank polygon is derived from these lines under ODbL. Simplify to 3 m, buffer each side by 6 m,
then simplify to 1 m. The 12 m width and continuous water are illustrative. The modern covered channel
is a proxy for the [seasonal ancient stream](https://www.hydriaproject.info/en/case-studies/tracking-ilissos-river-in-athens/setting).
Its ancient confluence is uncertain. Only this mapped reach is shown.

## Survey limits

Rome is inland. The two depressions 6 m below its datum do not represent sea.
Athens uses the largest connected patch touching the crop at or below sea level.
Water in that patch is level at 44 m below the city datum.

Pompeii uses the existing reconstructed AD 79 Sarno centreline and bed widths
in the Pompeii terrain bake. The six controls follow the Bottaro course after
Pescatore et al. (2001). Widths from 124 to 208 m are illustrative. The banks
follow that line between posts. No new source or route was added.

Towards the limits of each survey, relief, rivers and land cover fade into a
neutral plain. The plain carries no measured terrain or coastline information.
