"""Sleeves, bare arms and hands bound to the same wrist and shoulder pivots."""
from people_anatomy import arm_section
from people_tailoring import shape_rings, sleeve, forearm


def arms(model, long=False):
    model.select("arms-long" if long else "arms")
    for side, arm in [(-1, 4), (1, 7)]:
        across = side * .112
        elbow, wrist = arm + 1, arm + 2
        upper = [
            (.64, -.018, across, .030, .028, arm),
            (.68, -.014, across - side * .003, .029, .026, arm),
            (.712, -.01, across - side * .005, .034, .028, arm),
            (.737, -.006, across - side * .006, .035, .029, (arm, 2, .24)),
            (.752, -.005, across - side * .009, .03, .027, (arm, 2, .65)),
            (.763, -.005, across - side * .012, .022, .021, 2),
            (.769, -.005, across - side * .017, .012, .012, 2),
        ]
        shoulder = across
        across = side * .118
        lower = [
            (.422, .015, .016, wrist),
            (.436, .012, .017, (elbow, wrist, .18)),
            (.478, .002, .02, elbow),
            (.521, -.009, .027, elbow),
            (.543, -.015, .026, (elbow, arm, .08)),
            (.57, -.024, .022, (elbow, arm, .5)),
            (.588, -.023, .024, (arm, elbow, .19)),
            (.614, -.02, .028, arm),
            (.64, -.018, .029, arm),
        ]
        if not model.fine:
            upper = [upper[index] for index in (0, 3, 5, 6)]
            lower = [lower[index] for index in (0, 3, 5, 8)]
        if model.fine:
            upper = list(shape_rings(upper))
            if long:
                lower[0:1] = [(.42, .015, .016, wrist), (.421, .015, .019, wrist),
                              (.43, .013, .02, (elbow, wrist, .4)), (.432, .013, .018, (elbow, wrist, .3))]
            lower = list(shape_rings(lower, .012))
        fore = [(height, ahead, across - side * .006 * max(0, (height - .57) / .07),
                 *(arm_section(height, .002 if long else 0) if .435 <= height < .64 else (radius, radius * .9)),
                 joint) for height, ahead, radius, joint in lower]
        if long:
            # One long sleeve, without a second cuff halfway up the biceps.
            below, above = forearm(side, True), sleeve(side)
            model.loft("top", fore[:-1] + upper, 14,
                       sculpt=lambda x, y, z, a: (below if y < .64 else above)(x, y, z, a))
        else:
            if model.fine:
                upper[0:1] = [(.637, -.018, shoulder, .032, .029, arm),
                              (.639, -.018, shoulder, .033, .03, arm),
                              (.646, -.018, shoulder, .033, .03, arm),
                              (.648, -.018, shoulder, .032, .029, arm)]
            model.loft("top", upper, 14 if model.fine else 6, sculpt=sleeve(side) if model.fine else None)
            model.loft("sleeve", fore, 14 if model.fine else 6, sculpt=forearm(side, False) if model.fine else None)
        hand(model, across, side, wrist)


def hand(model, across, side, wrist):
    model.loft("skin", [(.371, .026, across, .016, .009, wrist), (.386, .023, across, .021, .011, wrist),
                        (.404, .02, across, .021, .013, wrist), (.428, .014, across, .015, .012, wrist)],
               16 if model.fine else 5, .76)
    model.loft("skin", [(.373, .047, across - side * .008, .004, .004, wrist),
                        (.38, .046, across - side * .007, .007, .007, wrist),
                        (.397, .038, across - side * .005, .009, .008, wrist),
                        (.408, .031, across, .007, .007, wrist)], 8 if model.fine else 4)
    if model.fine:
        for index, end in enumerate((.346, .339, .336, .34)):
            ahead = .01 + index * .01
            model.loft("skin", [(end, ahead + .008, across - side * .008, .003, .003, wrist),
                                (end + .005, ahead + .007, across - side * .006, .0048, .005, wrist),
                                (.365, ahead + .003, across, .005, .007, wrist),
                                (.385, ahead, across, .0055, .008, wrist)], 7)
    else:
        model.oval("skin", (.029, .363, across), (.019, .026, .009), wrist)


def bare_arms(model):
    model.select("arms-bare")
    for side, arm in [(-1, 4), (1, 7)]:
        elbow, wrist = arm + 1, arm + 2
        # One surface from the wrist to the deltoid. The elbow sits behind
        # the biceps and the forearm tapers toward the base of the palm.
        rings = [
            (.416, .016, .118, *arm_section(.416), wrist),
            (.443, .011, .12, *arm_section(.443), (elbow, wrist, .18)),
            (.485, .001, .122, *arm_section(.485), elbow),
            (.521, -.009, .121, *arm_section(.521), elbow),
            (.544, -.015, .118, *arm_section(.544), (elbow, arm, .08)),
            (.57, -.025, .116, *arm_section(.57), (elbow, arm, .5)),
            (.595, -.021, .115, *arm_section(.595), (arm, elbow, .13)),
            (.638, -.014, .113, *arm_section(.638), arm),
            (.675, -.011, .109, *arm_section(.675), arm),
            (.699, -.01, .106, .027, .024, arm),
            (.725, -.007, .104, .034, .032, (arm, 2, .14)),
            (.743, -.005, .102, .034, .031, (arm, 2, .38)),
            (.757, -.005, .097, .029, .026, (arm, 2, .69)),
            (.766, -.005, .091, .019, .018, 2),
            (.77, -.004, .086, .011, .009, 2),
        ]
        rows = shape_rings(rings) if model.fine else [rings[i] for i in (0, 3, 5, 7, 9, 11, 13)]
        model.loft("skin", [(y, x, side * z, d, w, j) for y, x, z, d, w, j in rows],
                   14 if model.fine else 6, sculpt=forearm(side, False))
        hand(model, side * .118, side, wrist)
