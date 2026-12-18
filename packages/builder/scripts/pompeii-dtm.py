"""Sample INGV TINITALY 1.1 at WGS84 points supplied by the city projection."""
import json
import sys

import numpy as np
from pyproj import Transformer
from tifffile import TiffFile

lat, lon = np.asarray(json.load(sys.stdin)).T
x, y = Transformer.from_crs(4326, 32632, always_xy=True).transform(lon, lat)
with TiffFile(sys.argv[1]) as tile:
    page = tile.pages[0]
    _, _, _, west, north, _ = page.tags["ModelTiepointTag"].value
    dx, dy, _ = page.tags["ModelPixelScaleTag"].value
    dem = page.asarray()

# The tie point is the upper left pixel corner. Interpolate between centres.
u, v = (x - west) / dx - 0.5, (north - y) / dy - 0.5
i, j = np.floor(u).astype(int), np.floor(v).astype(int)
if i.min() < 0 or j.min() < 0 or i.max()+1 >= dem.shape[1] or j.max()+1 >= dem.shape[0]:
    raise ValueError("TINITALY tile does not cover Pompeii")
a, b = u-i, v-j
z = ((1-a)*dem[j, i] + a*dem[j, i+1])*(1-b) + ((1-a)*dem[j+1, i] + a*dem[j+1, i+1])*b
if not np.all((z > 0) & (z < 100)):
    raise ValueError("Missing or implausible Pompeii elevations")
json.dump(z.tolist(), sys.stdout)
