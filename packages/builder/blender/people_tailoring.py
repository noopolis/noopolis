import math


def mound(x, center, width):
    return math.exp(-((x - center) / width) ** 2)


def light(part, paint, point):
    x, y, z = point
    side = abs(z)
    if part == "head":
        eye = mound(y, .927, .01) * mound(side, .031, .022)
        nose = mound(y, .885, .005) * mound(side, .006, .012)
        lip = mound(y, .861, .004) * mound(side, 0, .013)
        return 1 - (.16 * eye + .22 * nose + .09 * lip) * mound(x, .088, .027) - .11 * mound(y, .836, .013)
    if part in ("woman", "man", "child", "elder"):
        if paint == "skin":
            return 1 - .22 * mound(y, .826, .021) - .09 * mound(y, .785, .008)
        shoulder = mound(side, .091, .022) * mound(y, .684, .057)
        folds = mound(y - .18 * z, .526, .012) + .75 * mound(y + .15 * z, .491, .01)
        return 1 - .18 * shoulder - .087 * folds - .1 * mound(y, .763, .017) * mound(side, 0, .075)
    if part.startswith("arms"):
        return 1 - .17 * mound(side, .089, .018) * mound(y, .67, .08) - .12 * mound(y, .631, .012)
    if part == "legs":
        return 1 - .16 * mound(side, 0, .026) - .17 * mound(y, .426, .039) - .18 * mound(y, .057, .006) - .09 * mound(y + .018 * z, .227, .013)
    return 1


def shape_rings(rings, step=.012):
    def pairs(influence):
        if isinstance(influence, int):
            return {influence: 1.}
        a, b, weight = influence
        return {a: 1 - weight, b: weight}

    for index, (a, b) in enumerate(zip(rings, rings[1:])):
        yield a
        if b[0] - a[0] < step:
            continue
        left = rings[max(index - 1, 0)]
        right = rings[min(index + 2, len(rings) - 1)]
        mid = [(u + v) / 2 + (b[0] - a[0]) / 8 *
               ((v - x) / (b[0] - left[0]) - (y - u) / (right[0] - a[0]))
               for x, u, v, y in zip(left[:-1], a[:-1], b[:-1], right[:-1])]
        weights = pairs(a[-1])
        for number, influence in pairs(b[-1]).items():
            weights[number] = weights.get(number, 0) + influence
        ranked = sorted(weights, key=weights.get, reverse=True)
        joint = ranked[0] if len(ranked) == 1 else (ranked[0], ranked[1], weights[ranked[1]] / 2)
        yield (*mid, joint)
    yield rings[-1]


def shirt(kind, fine):
    def shape(x, y, z, angle):
        c, s = math.cos(angle), math.sin(angle)
        front, back = max(0, c), max(0, -c)
        side = abs(z)
        pec = .018 if kind == "woman" else .002 if kind == "child" else .009
        x += pec * front * mound(side, .04, .044) * mound(y, .665, .043)
        x -= .005 * back * mound(side, .04, .028) * mound(y, .693, .048)
        x += (.013 if kind == "elder" else .004) * front * mound(y, .539, .048)
        x -= .004 * front * mound(y, .746 - side * .14, .01)
        x += .002 * front * mound(y, .755 - side * .14, .014)
        if not fine:
            return x, z
        tension = math.sin(angle * 5 + y * 18) * .002 * mound(y, .59, .093)
        pit = y - .42 * side
        tension += mound(side, .088, .042) * (.004 * mound(pit, .655, .009) - .004 * mound(pit, .643, .009))
        tension += .002 * math.sin(136 * y - 2 * s) * mound(y, .563, .067)
        tension += .0018 * mound(c, .025, .09)
        waist = y - .021 * s - .009 * math.cos(angle * 3)
        fold = .004 * mound(waist, .515, .012) - .004 * mound(waist, .534, .011)
        fold += .005 * mound(y + .018 * s, .494, .01)
        return x + c * (fold + tension), z + s * (fold + tension)
    return shape


def neck(model, kind):
    w = .905 if kind in ("woman", "child") else 1.
    model.loft("skin", [(y, cx, 0, depth * w, wide * w, joint)
                        for y, cx, depth, wide, joint in [
                            (.765, -.006, .036, .043, 2), (.782, -.005, .04, .05, 2),
                            (.791, -.005, .036, .039, (2, 3, .26)), (.804, -.005, .032, .032, (2, 3, .5)),
                            (.82, -.004, .031, .031, (3, 2, .24)), (.837, -.002, .031, .03, 3),
                            (.866, .005, .029, .028, 3)]], 24, .93)
    model.loft("collar", [(.774, -.003, 0, .046, .075, 2), (.777, -.004, 0, .046, .069, 2),
                          (.783, -.004, 0, .043, .052, 2), (.785, -.004, 0, .042, .051, 2),
                          (.7855, -.004, 0, .039, .048, 2)], 36, .95, .91,
               sculpt=lambda x, y, z, a: (x + .004 * max(math.cos(a), 0), z))


def sleeve(side):
    def shape(x, y, z, a):
        c, s = math.cos(a), math.sin(a)
        delta = .001 * mound(y, .707, .03) + .001 * mound(y, .688, .027) * max(0, c)
        delta += .0015 * mound(y - side * .018 * s, .704, .004)
        delta -= .002 * mound(y + side * .01 * s, .669, .009)
        delta += .0018 * mound(y - side * .004 * s, .652, .005)
        return x + c * delta, z + s * delta
    return shape


def forearm(side, long):
    def shape(x, y, z, a):
        c, s = math.cos(a), math.sin(a)
        if long:
            crease = y - .011 * side * s + .004 * c
            fold = .0032 * math.sin(250 * crease) * mound(y, .571, .034) * (.8 + .35 * c)
            cuff = .0033 * mound(crease, .454, .016) + .002 * math.sin(207 * crease) * mound(y, .463, .03)
            cloth = fold + cuff + .0025 * mound(y, .529, .09)
            return x + c * cloth, z + s * cloth
        x += .004 * mound(y, .617, .027) * max(0, c)
        x -= .0035 * mound(y, .567, .016) * max(0, -c)
        z += side * .003 * s * s * mound(y, .523, .024)
        return x, z
    return shape


def leg(side):
    def shape(x, y, z, a):
        c, s = math.cos(a), math.sin(a)
        x += .006 * mound(y, .335, .054) * max(0, c)
        x -= .002 * mound(y, .164, .039) * max(0, -c)
        x += .004 * mound(y, .244, .015) * max(0, c)
        z += side * .003 * mound(y, .304, .045)
        fullness = .002 * mound(y, .148, .11) + .002 * mound(y, .24, .047) + .003 * mound(y, .405, .088)
        crease = .0025 * math.sin(y * 192 + 1.9 * s) * mound(y, .228, .039) * (1 - .5 * c)
        fold = fullness + crease + .002 * math.sin(y * 188 + 1.8 * s) * mound(y, .08, .03)
        fold += .0016 * mound(c, 0, .09) * max(0, side * s)
        return x + c * fold, z + s * fold
    return shape


def shoes(model, across, ankle):
    def edge(y, center, length, width):
        return y, center, across, length, width, ankle

    def sole(x, y, z, a):
        return x, across + (z - across) * (1 - .16 * mound(x, .014, .03))

    model.loft("shoe", [edge(.0005, .032, .067, .029), edge(.002, .033, .071, .032),
                        edge(.007, .033, .072, .0325), edge(.014, .033, .071, .032)], 24, .73, .54, sculpt=sole, cap_top=False)
    model.loft("shoe", [edge(.014, .033, .071, .032), edge(.017, .033, .071, .032),
                        edge(.0185, .033, .07, .0315)], 24, .73, .8, sculpt=sole, cap_bottom=False)
    model.loft("shoe", [edge(.017, .033, .07, .031), edge(.022, .033, .069, .031),
                        edge(.029, .031, .065, .03), edge(.034, .028, .06, .029),
                        edge(.038, .021, .051, .029), edge(.046, .01, .04, .028),
                        edge(.057, .001, .031, .027), edge(.065, -.001, .029, .027)], 24, .78, sculpt=sole)
    model.loft("shoe", [edge(.059, 0, .032, .028), edge(.066, -.001, .03, .028),
                        edge(.068, -.001, .027, .026)], 20, .87, .78)
    for x, y in [(.031, .058), (.04, .051), (.049, .046), (.058, .043)]:
        model.cord("lace", [(x - .004, y - .006, across - .014), (x, y, across),
                            (x - .004, y - .006, across + .014)], .00135, ankle)
