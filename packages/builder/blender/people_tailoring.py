import math


def mound(x, center, width):
    return math.exp(-((x - center) / width) ** 2)


def shape_rings(rings):
    def pairs(influence):
        if isinstance(influence, int):
            return {influence: 1.}
        a, b, weight = influence
        return {a: 1 - weight, b: weight}

    for index, (a, b) in enumerate(zip(rings, rings[1:])):
        yield a
        if b[0] - a[0] < .012:
            continue
        left = rings[max(index - 1, 0)]
        right = rings[min(index + 2, len(rings) - 1)]
        mid = [(9 * (u + v) - x - y) / 16 for x, u, v, y in zip(left[:-1], a[:-1], b[:-1], right[:-1])]
        weights = pairs(a[-1])
        for number, influence in pairs(b[-1]).items():
            weights[number] = weights.get(number, 0) + influence
        ranked = sorted(weights, key=weights.get, reverse=True)
        joint = ranked[0] if len(ranked) == 1 else (ranked[0], ranked[1], weights[ranked[1]] / 2)
        yield (*mid, joint)
    yield rings[-1]


def shirt(kind):
    def shape(x, y, z, angle):
        c, s = math.cos(angle), math.sin(angle)
        front, back = max(0, c), max(0, -c)
        side = abs(z)
        pec = .012 if kind == "woman" else .002 if kind == "child" else .006
        x += pec * front * mound(side, .038, .034) * mound(y, .659, .038)
        x -= .005 * back * mound(side, .04, .028) * mound(y, .693, .048)
        x += (.012 if kind == "elder" else .005) * front * mound(y, .539, .048)
        x -= .004 * front * mound(y, .746 - side * .14, .01)
        x += .002 * front * mound(y, .755 - side * .14, .014)
        tension = math.sin(angle * 5 + y * 18) * .003 * mound(y, .59, .093)
        waist = y - .021 * s - .009 * math.cos(angle * 3)
        fold = .006 * mound(waist, .515, .012) - .003 * mound(waist, .534, .011)
        fold += .004 * mound(y + .018 * s, .494, .01)
        return x + c * (fold + tension), z + s * (fold + tension)
    return shape


def neck(model, kind):
    w = .905 if kind in ("woman", "child") else 1.
    model.loft("skin", [(y, cx, 0, depth * w, wide * w, joint)
                        for y, cx, depth, wide, joint in [
                            (.765, -.006, .047, .064, 2), (.782, -.005, .04, .05, 2),
                            (.791, -.005, .036, .039, (2, 3, .26)), (.804, -.005, .032, .032, (2, 3, .5)),
                            (.82, -.004, .031, .031, (3, 2, .24)), (.837, -.003, .036, .034, 3),
                            (.856, -.004, .04, .043, 3)]], 24, .93)
    model.loft("collar", [(.766, -.003, 0, .051, .067, 2), (.774, -.004, 0, .049, .063, 2),
                          (.783, -.004, 0, .044, .052, 2), (.785, -.004, 0, .042, .051, 2),
                          (.7855, -.004, 0, .039, .048, 2)], 36, .95, .85,
               sculpt=lambda x, y, z, a: (x + .004 * max(math.cos(a), 0), z))


def sleeve(side):
    def shape(x, y, z, a):
        c, s = math.cos(a), math.sin(a)
        delta = .003 * mound(y, .707, .03) + .002 * mound(y, .688, .027) * max(0, c)
        delta -= .002 * mound(y + side * .01 * s, .669, .009)
        delta += .0018 * mound(y - side * .004 * s, .652, .005)
        return x + c * delta, z + s * delta
    return shape


def forearm(side):
    def shape(x, y, z, a):
        c, s = math.cos(a), math.sin(a)
        x += .004 * mound(y, .617, .027) * max(0, c)
        x -= .0035 * mound(y, .567, .016) * max(0, -c)
        z += side * .003 * s * s * mound(y, .523, .024)
        return x, z
    return shape


def leg(side):
    def shape(x, y, z, a):
        c, s = math.cos(a), math.sin(a)
        x += .006 * mound(y, .335, .054) * max(0, c)
        x -= .004 * mound(y, .164, .039) * max(0, -c)
        x += .004 * mound(y, .244, .015) * max(0, c)
        z += side * .003 * mound(y, .304, .045)
        fullness = .004 * mound(y, .148, .11) + .003 * mound(y, .405, .088)
        fold = fullness + .0018 * math.sin(y * 196 + 1.8 * s) * (mound(y, .228, .045) + mound(y, .08, .03))
        return x + c * fold, z + s * fold
    return shape


def shoes(model, across, ankle):
    def edge(y, center, length, width):
        return y, center, across, length, width, ankle

    def sole(x, y, z, a):
        return x, across + (z - across) * (1 - .16 * mound(x, .014, .03))

    model.loft("shoe", [edge(.0005, .032, .067, .029), edge(.002, .033, .071, .032),
                        edge(.007, .033, .072, .0325), edge(.014, .033, .071, .032)], 24, .73, .54, sculpt=sole)
    model.loft("shoe", [edge(.014, .033, .071, .032), edge(.017, .033, .071, .032),
                        edge(.0185, .033, .07, .0315)], 24, .73, .8, sculpt=sole)
    model.loft("shoe", [edge(.017, .033, .07, .031), edge(.022, .033, .069, .031),
                        edge(.029, .031, .065, .03), edge(.034, .028, .06, .029),
                        edge(.038, .021, .051, .029), edge(.046, .01, .04, .028),
                        edge(.057, .001, .031, .027), edge(.065, -.001, .029, .027)], 24, .78, sculpt=sole)
    model.loft("shoe", [edge(.059, 0, .032, .028), edge(.066, -.001, .03, .028),
                        edge(.068, -.001, .027, .026)], 20, .87, .78)
    for x, y in [(.031, .058), (.04, .051), (.049, .046), (.058, .043)]:
        model.cord("lace", [(x - .004, y - .006, across - .014), (x, y, across),
                            (x - .004, y - .006, across + .014)], .00135, ankle)
