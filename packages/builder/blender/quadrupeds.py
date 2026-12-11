# Four-legged bodies (cats, dog breeds, the horse) as lumps in the trot frame of the walk (body-gait.ts): ahead along
# +x, up along y, feet on y = 0, the front legs at x > 0 and the hind legs at x < 0, the chest's front near x = 0.32
# and the rump near x = -0.40, so the head lies past x = 0.36 and the tail past x = -0.42. Each animal is given in
# real metres and fitted to that frame: its `scale` is how large the frame is drawn against the robot, and `legs` how
# tall its legs stand there (to the underside of the chest), which the walk and the idle bends read.
import math

from body_mesh import Lump, chain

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
    "horse": dict(withers=1.55, length=1.6, leg=.85, width=.55, skull=.38, muzzle=.24, muzzleW=.17, headW=.22,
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


def _legs(f, pose):
    """The four legs as lumps: shoulder, elbow, forearm, wrist and paw ahead; thigh, stifle, gaskin, hock and paw behind.
    Thickness follows the chest's width, so a sturdy breed has sturdy legs; the paw is its own size."""
    L, D, W, r = f["leg"], f["depth"], f["width"], f["paw"]
    g = W * (.098 if f.get("hooves") else .13) * f["leanness"]
    out = []
    for side in (-1, 1):
        z = side * W * .3
        if pose == "standing":
            front = [(.21, L + D * .3, z * 1.05, g * 1.9), (.17, L * .93, z, g * 1.25), (.18, L * .55, z, g * 1.0),
                     (.19, L * .2, z, g * .78), (.2, r * .8, z * 1.02, g * .82)]
            hind = [(-.25, L + D * .34, side * W * .32, g * 1.85), (-.19, L * .7, z * 1.05, g * 1.4), (-.24, L * .46, z, g * 1.0),
                    (-.31, L * .25, z, g * .74), (-.29, r * .8, z * 1.02, g * .78)]
        else:
            # Lying: forelegs out ahead on the ground, hind legs folded under the haunch, paws beside the body.
            low = r * 1.1
            front = [(.21, low + D * .35, z * 1.05, g * 1.9), (.18, low + g, z, g * 1.25), (.3, low * .9, z, g * 1.0),
                     (.4, low * .8, z, g * .8), (.46, r * .8, z * 1.02, g * .82)]
            hind = [(-.26, low + D * .45, side * W * .42, g * 2.3), (-.16, low + D * .2, side * W * .55, g * 1.4),
                    (-.25, low * 1.1, side * W * .6, g * 1.0), (-.3, low * .9, side * W * .55, g * .8),
                    (-.12, r * .8, side * W * .62, g * .78)]
        out += chain("leg", front[:3]) + chain("foot", front[2:])
        out += chain("leg", hind[:3]) + chain("foot", hind[2:])
        for paw_at in (front[-1], hind[-1]):
            if f.get("hooves"):
                out.append(Lump("hoof", (paw_at[0] + r * .1, r * .75, paw_at[2]), (r * 1.05, r * .8, r * 1.0)))
            else:
                out.append(Lump("foot", (paw_at[0] + r * .3, r * .45, paw_at[2]), (r * .8, r * .45, r * .62)))
    return out


def _trunk(f, low):
    """The trunk: chest and brisket, ribs, a tucked loin, the rump and the haunches, shoulders and withers."""
    L, D, W = (f["paw"] * 1.1 if low else f["leg"]), f["depth"], f["width"]
    lean, slope = f["leanness"], f.get("slope", 0)
    tuck = .12 * D / lean
    return [
        Lump("body", (.2, L + D * .5, 0), (.13, D * .5, W * .48)),
        Lump("body", (.25, L + D * .35, 0), (.08, D * .34, W * .38)),
        Lump("body", (.04, L + D * .54, 0), (.15, D * .46, W * .52 * lean)),
        Lump("body", (-.14, L + D * .58 + tuck, 0), (.14, D * .38, W * .45 * lean)),
        Lump("body", (-.3, L + D * .56 - slope, 0), (.11, D * .42, W * .47)),
        Lump("body", (-.36, L + D * .62 - slope, 0), (.06, D * .3, W * .34)),
        Lump("body", (.16, L + D * .82, 0), (.11, D * .22, W * .3)),
    ] + [Lump("body", (-.27, L + D * .5 - slope, s * W * .26), (.09, D * .33, W * .2)) for s in (-1, 1)] \
      + [Lump("body", (.19, L + D * .55, s * W * .3), (.09, D * .38, W * .2)) for s in (-1, 1)]


def _head(f, low, sleeping):
    """The neck, skull, cheeks, muzzle, jaw and nose; and where the head sits (for its ears and eyes)."""
    L, D, W = (f["paw"] * 1.1 if low else f["leg"]), f["depth"], f["width"]
    sk, mz, hw = f["skull"], f["muzzle"], f["headW"]
    base = (.27, L + D * .78)
    if sleeping:
        head = (.47, f["paw"] * 2.2 + sk * .42)
    else:
        # The neck rises ahead of the withers: long necks carry the head higher and further ahead.
        head = (.34 + sk * .45 + f["neck"] * .4, L + D + f["neck"] * (.5 if not low else .3) + sk * .15)
    neckR = max(W * .33, hw * .4)
    lumps = chain("neck", [(base[0] - .02, base[1] - D * .12, 0, neckR * 1.3), ((base[0] + head[0]) / 2, (base[1] + head[1]) / 2 - .01, 0, neckR * 1.05),
                           (head[0] - sk * .25, head[1] - sk * .12, 0, hw * .4)], step=.45)
    hx, hy = head
    lumps += [
        # The cranium, the back of the skull, and the brows over the eyes at the stop.
        Lump("head", (hx, hy, 0), (sk * .5, sk * .5, hw * .55)),
        Lump("head", (hx + sk * .22, hy - sk * .2, 0), (sk * .3, sk * .3, hw * .42)),
        Lump("head", (hx - sk * .16, hy + sk * .04, 0), (sk * .34, sk * .38, hw * .44)),
    ] + [Lump("head", (hx + sk * .3, hy + sk * .1, s * hw * .2), (sk * .16, sk * .15, hw * .16)) for s in (-1, 1)]
    if f["name"] == "cat":
        lumps += [Lump("muzzle", (hx + sk * .45, hy - sk * .2, s * hw * .17), (sk * .24, sk * .22, hw * .2)) for s in (-1, 1)]
    # The muzzle from the stop to the nose, narrowing, its top below the skull's.
    drop = f.get("drop", .08) * mz
    tip = hx + sk * .42 + mz * math.sqrt(1 - min(.8, f.get("drop", .08)) ** 2)
    my = hy - sk * .18
    lumps += chain("muzzle", [(hx + sk * .38, my, 0, f["muzzleW"] * .47), (tip - f["muzzleW"] * .2, my - drop, 0, f["muzzleW"] * .38)], step=.4)
    lumps.append(Lump("muzzle", ((hx + sk * .3 + tip) / 2, my - drop / 2 - f["muzzleW"] * .32, 0),
                      ((tip - hx - sk * .3) / 2 + sk * .05, f["muzzleW"] * .22, f["muzzleW"] * .38)))
    nose = (tip + f["muzzleW"] * .12, my - drop - sk * .02, 0)
    lumps.append(Lump("nose", nose, (f["muzzleW"] * .18, f["muzzleW"] * .15, f["muzzleW"] * .22)))
    return lumps, (hx, hy), nose


def _tail(f, low, sleeping):
    L, D = (f["paw"] * 1.1 if low else f["leg"]), f["depth"]
    root = (-.39, L + D * .78)
    n, r, kind = f["tailLen"], f["tailR"], f["tail"]
    if sleeping or (low and kind not in ("stub",)):
        # Down to the ground and round the side toward the front paws.
        pts = [(root[0], root[1], 0, r), (-.46, r * 1.2, .06, r * .95), (-.32, r, f["width"] * .7, r * .85), (-.32 + n * .5, r, f["width"] * .75, r * .6)]
        if kind in ("stub", "horse"):
            pts = pts[:2]
        return chain("tail", pts, step=.45)
    if kind == "stub":
        return [Lump("tail", (root[0] - r * .4, root[1] + r * .3, 0), (r * 1.2, r, r))]
    if kind == "cat":
        pts = [(root[0], root[1], 0, r * 1.25), (-.48, root[1] + n * .12, .016, r * 1.05), (-.56, root[1] + n * .45, .05, r * .91),
               (-.55, root[1] + n * .78, .061, r * .78), (-.51, root[1] + n * .9, .044, r * .71), (-.45, root[1] + n * .92, .012, r * .59)]
    elif kind == "curl":
        pts = [(root[0], root[1], 0, r), (-.48, root[1] + n * .35, 0, r * 1.1), (-.42, root[1] + n * .62, 0, r * 1.05),
               (-.32, root[1] + n * .55, 0, r * .9)]
    elif kind == "up":
        pts = [(root[0], root[1], 0, r), (-.47, root[1] + n * .45, 0, r * .85), (-.5, root[1] + n * .92, 0, r * .55)]
    elif kind == "pompon":
        pts = [(root[0], root[1], 0, r), (-.45, root[1] + n * .7, 0, r * .9)]
    elif kind == "horse":
        pts = [(root[0], root[1] + .02, 0, r), (-.45, root[1] - n * .25, 0, r * 1.3), (-.47, root[1] - n * .7, 0, r * 1.5),
               (-.46, root[1] - n * .95, 0, r * 1.1)]
    else:
        # Hanging tails: an otter tail thick at the root, a bushy one low and full, a thin whip.
        k = {"otter": (1.25, .7), "bushy": (1.5, 1.3), "thin": (1.0, .45)}[kind]
        pts = [(root[0], root[1], 0, r * k[0]), (-.48, root[1] - n * .15, .01, r * (k[0] + k[1]) / 2),
               (-.59, root[1] - n * .48, .032, r * k[1]), (-.67, root[1] - n * .69, .046, r * k[1] * .78),
               (-.727, root[1] - n * .74, .044, r * k[1] * .45)]
    lumps = chain("tail", pts, step=.45)
    if kind == "pompon":
        lumps.append(Lump("tail", (-.45, root[1] + n * .8, 0), (r * 2.4, r * 2.4, r * 2.4)))
    return lumps


def _coat(f, low, sleeping):
    """Extra coat: a poodle's clipped puffs, a husky's ruff, a terrier's wiry beard, a spaniel's feathering, a mane."""
    L, D, W = (f["paw"] * 1.1 if low else f["leg"]), f["depth"], f["width"]
    out, fluff = [], f.get("fluff")
    if f.get("ruff"):
        out.append(Lump("neck", (.3, L + D * .75, 0), (.08, D * .45, W * .6)))
    if fluff == "poodle":
        out.append(Lump("body", (.18, L + D * .55, 0), (.17, D * .66, W * .66)))
        if not low:
            out += [Lump("foot", (x, f["paw"] * 2.6, s * W * .32), (f["paw"] * 1.15,) * 3) for x in (.2, -.29) for s in (-1, 1)]
    if fluff == "feather":
        out.append(Lump("body", (.05, L + D * .2, 0), (.2, D * .28, W * .45)))
    if f.get("hooves"):
        # The mane along the top of the neck, from the poll to the withers.
        head = _head(f, low, sleeping)[1]
        out += chain("mane", [(.2, L + D * 1.02, 0, W * .1), (head[0] - f["skull"] * .3, head[1] + f["skull"] * .2, 0, W * .09)], step=.5)
    if fluff == "wire":
        # A terrier's beard and brows.
        head = _head(f, low, sleeping)[1]
        out.append(Lump("muzzle", (head[0] + f["skull"] * .55, head[1] - f["skull"] * .35, 0), (f["skull"] * .3, f["skull"] * .25, f["headW"] * .3)))
    return out


def lumps_of(f, pose):
    """Every lump of an animal in a pose, and the head's place and its nose's."""
    low, sleeping = pose != "standing", pose == "sleeping"
    head, at, nose = _head(f, low, sleeping)
    lumps = _trunk(f, low) + _legs(f, pose) + head + _tail(f, low, sleeping) + _coat(f, low, sleeping)
    return lumps, at, nose


def rested(f, pose):
    """The lumps of a pose, each carrying its place in the standing pose (in the same order: one lump each)."""
    standing, _, _ = lumps_of(f, "standing")
    posed, at, nose = lumps_of(f, pose)
    if len(standing) == len(posed):
        for a, b in zip(posed, standing):
            a.rest = b.at
    else:
        # Chains differ in length between poses: carry each by the nearest standing lump of its part.
        for a in posed:
            same = [b for b in standing if b.part == a.part] or standing
            a.rest = min(same, key=lambda b: math.dist(b.at, a.at)).at
    return posed, at, nose
