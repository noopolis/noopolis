"""Run before build-doral-parking.py. Brings the palms of lidar-site.json to the crowns of the air picture: two measured points in one
crown become one palm, and the crowns that the measured points miss (read off the picture) are added. A second run changes nothing."""
import json
import math
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
SITES = [REPO / "packages/registry/cities/doral/lidar-site.json", REPO / "packages/builder/public/doral-scene/lidar-site.json"]
UNIT, SHARE = 2.4, 0.52
# The field of palms beside the gatehouse and the row between the drive and the car park: x and z in tenths of a unit, height in decimetres.
FIELD = [(-1062, 793), (-1047, 800), (-1052, 820), (-1067, 832), (-1050, 843), (-1037, 787), (-1025, 820), (-1035, 840), (-1022, 850),
         (-1027, 877), (-1012, 872), (-1017, 900), (-1000, 892), (-1005, 907), (-995, 920), (-982, 900), (-975, 920), (-980, 933),
         (-957, 905), (-950, 920), (-970, 945)]
ROW = [(-1107, -12), (-1095, 15), (-1088, 40), (-1078, 66), (-1070, 92), (-1065, 120), (-1065, 140), (-1068, 155), (-1070, 173),
       (-1075, 192), (-1080, 210), (-1077, 232), (-1085, 245), (-1067, 270), (-1055, 275)]
ADDED = [(x, z, 92, 46) for x, z in FIELD] + [(x, z, 68, 38) for x, z in ROW]
LEAF = (78, 94, 58)


def main():
    site = json.loads(SITES[0].read_text())
    trees = [site["trees"][i:i + 8] for i in range(0, len(site["trees"]), 8)]
    before = len(trees)
    trees += [[x, z, high, wide, 1, *LEAF] for x, z, high, wide in ADDED]
    kept, cells = [], {}
    # The highest crown of a clump stays. Only palms (kinds 0 to 3) are merged, broad trees may touch.
    for tree in sorted(trees, key=lambda t: (-t[2], t[0], t[1])):
        x, z, wide = tree[0] / 10, tree[1] / 10, max(20, tree[3]) / 10 / UNIT
        cell = (math.floor(x / 4), math.floor(z / 4))
        near = [other for dx in (-1, 0, 1) for dz in (-1, 0, 1) for other in cells.get((cell[0] + dx, cell[1] + dz), [])]
        if tree[4] < 4 and any(math.hypot(x - a, z - b) < SHARE * (wide + r) / 2 for a, b, r in near):
            continue
        kept.append(tree)
        if tree[4] < 4:
            cells.setdefault(cell, []).append((x, z, wide))
    kept.sort(key=lambda t: (t[1], t[0]))
    site["trees"] = [value for tree in kept for value in tree]
    text = json.dumps(site, separators=(",", ":"))
    for path in SITES:
        path.write_text(text + ("\n" if path.read_text().endswith("\n") else ""))
    print(before, "measured,", len(kept), "after")


main()
