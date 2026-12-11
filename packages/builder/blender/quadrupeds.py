# Measurements in metres, fitted to the same frame as the walk and the furniture.
# Metres per frame unit at scale 1: an average man (1.75 m) stands 1.035 frame units at scale 1.17.
METRES = 1.445
# The frame length from the rump to the front of the chest.
LENGTH = .72

# Real sizes in metres: height at the withers, length from rump to chest, leg (ground to the chest's underside),
# chest width; then the head (skull length, muzzle length and width), ears, tail and build.
SPECIES = {
    "cat": dict(withers=.24, length=.4, leg=.115, width=.13, skull=.078, muzzle=.012, muzzleW=.042, headW=.086,
                neck=.035, ears="cat", tail="cat", tailLen=.27, tailR=.019, leanness=.95, paw=.019, lift=.03, pattern="stripes"),
    "retriever": dict(withers=.57, length=.62, leg=.3, width=.27, skull=.13, muzzle=.11, muzzleW=.085, headW=.13,
                      neck=.14, ears="flop", tail="otter", tailLen=.4, tailR=.03, leanness=1.05, paw=.05, lift=.02),
    "shepherd": dict(withers=.62, length=.7, leg=.33, width=.26, skull=.14, muzzle=.12, muzzleW=.07, headW=.12,
                     neck=.16, ears="tall", tail="bushy", tailLen=.42, tailR=.035, leanness=1.0, paw=.05, lift=.03, slope=.05),
    "husky": dict(withers=.55, length=.6, leg=.3, width=.25, skull=.13, muzzle=.095, muzzleW=.07, headW=.12,
                  neck=.13, ears="up", tail="curl", tailLen=.36, tailR=.034, leanness=1.0, paw=.048, lift=.04, ruff=1),
    "poodle": dict(withers=.55, length=.55, leg=.33, width=.2, skull=.12, muzzle=.1, muzzleW=.055, headW=.1,
                   neck=.16, ears="flop", tail="pompon", tailLen=.2, tailR=.02, leanness=.85, paw=.04, lift=.08, fluff="poodle"),
    "dachshund": dict(withers=.23, length=.46, leg=.085, width=.15, skull=.1, muzzle=.085, muzzleW=.05, headW=.085,
                      neck=.08, ears="long", tail="thin", tailLen=.22, tailR=.018, leanness=1.0, paw=.035, lift=.04),
    "corgi": dict(withers=.28, length=.5, leg=.12, width=.2, skull=.11, muzzle=.07, muzzleW=.06, headW=.11,
                  neck=.09, ears="bat", tail="stub", tailLen=.05, tailR=.03, leanness=1.1, paw=.04, lift=.03),
    "beagle": dict(withers=.37, length=.42, leg=.19, width=.18, skull=.1, muzzle=.075, muzzleW=.06, headW=.095,
                   neck=.1, ears="long", tail="up", tailLen=.24, tailR=.022, leanness=1.05, paw=.04, lift=.03),
    "frenchie": dict(withers=.3, length=.33, leg=.15, width=.19, skull=.11, muzzle=.025, muzzleW=.075, headW=.13,
                     neck=.06, ears="rose", tail="stub", tailLen=.04, tailR=.025, leanness=1.05, paw=.04, lift=.02),
    "terrier": dict(withers=.3, length=.33, leg=.16, width=.14, skull=.09, muzzle=.06, muzzleW=.05, headW=.085,
                    neck=.08, ears="fold", tail="up", tailLen=.14, tailR=.022, leanness=1.0, paw=.035, lift=.06, fluff="wire"),
    "dalmatian": dict(withers=.58, length=.62, leg=.32, width=.24, skull=.13, muzzle=.11, muzzleW=.07, headW=.115,
                      neck=.15, ears="flop", tail="thin", tailLen=.42, tailR=.028, leanness=.95, paw=.048, lift=.03, pattern="spots"),
    "spaniel": dict(withers=.39, length=.42, leg=.19, width=.19, skull=.1, muzzle=.075, muzzleW=.065, headW=.1,
                    neck=.1, ears="spaniel", tail="stub", tailLen=.09, tailR=.025, leanness=1.05, paw=.042, lift=.04, fluff="feather"),
    "horse": dict(withers=1.60, length=1.6, leg=.85, width=.55, skull=.38, muzzle=.24, muzzleW=.17, headW=.22,
                  neck=.75, ears="horse", tail="horse", tailLen=.75, tailR=.07, leanness=1.0, paw=.075, lift=.0, hooves=1, drop=.6),
}


def fitted(name):
    """A species' sizes in frame units, with its scale and leg height."""
    s = dict(SPECIES[name])
    scale = s["length"] / METRES / LENGTH
    unit = METRES * scale
    f = {k: (v / unit if isinstance(v, float) and k not in ("leanness", "drop") else v) for k, v in s.items()}
    f["scale"], f["name"] = round(scale, 4), name
    f["depth"] = f["withers"] - f["leg"]
    return f
