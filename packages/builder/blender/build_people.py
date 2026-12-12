import os
import math
import sys
import subprocess
from pathlib import Path

sys.path.insert(0, os.path.dirname(__file__))
from people_sections import BUILDS
from people_mesh import JOINTS, Model, armature
from people_tailoring import shape_rings, shirt, neck, leg, shoes
from people_anatomy import trunk, contour, leg_section, leg_point
from people_arms import arms, bare_arms
from people_figure import figures
from body_glb import write_glb


def torso(model, kind):
    chest, waist, hip, front, depth = {
        "woman": (.096, .078, .106, .009, .073),
        "man": (.111, .091, .099, .004, .076),
        "elder": (.101, .098, .101, .012, .074),
        "child": (.087, .078, .088, .008, .067),
    }[kind]
    lean = .016 if kind == "elder" else 0
    model.select(kind)
    rings = [
        (.397, -.006, .034, hip * .44, 1),
        (.446, -.005, .064, hip * .88, 1),
        (.461, -.003, .069, hip * .93, 1),
        (.49, .001, .073, hip * .98, (1, 2, .12)),
        (.523, .003, .069, waist * 1.07, (1, 2, .4)),
        (.56, .001, .064, waist, (1, 2, .78)),
        (.596, .001, .067, waist * 1.055, 2),
        (.64, front * .58, depth * .966, chest * .925, 2),
        (.675, front, depth, chest, 2),
        (.705, .003, depth * .97, chest * 1.025, 2),
        (.734, -.003, .064, chest * 1.055, 2),
        (.753, -.006, .052, .111, 2),
        (.765, -.006, .044, .103, 2),
        (.776, -.004, .039, .071, 2),
        (.79, .002, .034, .04, 2),
    ]
    if not model.fine:
        rings = [rings[index] for index in (0, 2, 5, 8, 10, 14)]
    if model.fine:
        rings[-4:] = [(.746, -.005, .059, .113, 2), (.755, -.006, .055, .112, 2), (.763, -.006, .051, .104, 2),
                      (.768, -.005, .049, .095, 2), (.774, -.004, .045, .078, 2), (.78, -.004, .039, .055, 2)]
        rings = shape_rings(rings, .026)
    def cloth(x, y, z, angle):
        x, z = tailor(x, y, z, angle)
        return contour(x, y, z, math.cos(angle)) if kind != "child" else x, z

    tailor = shirt(kind, model.fine)
    model.loft("top", [(y, x - lean * max(0, 1 - abs(y - .687) / .12), 0,
                        *trunk(kind, y, deep, wide, .006), joint)
                       for y, x, deep, wide, joint in rings], 18 if model.fine else 8, .975, sculpt=cloth)
    if model.fine:
        neck(model, kind)
        return
    model.loft("skin", [(.767, -.004, 0, .039, .039, 2), (.796, .002, 0, .032, .03, (2, 3, .45)),
                        (.86, .006, 0, .029, .028, 3)])
    model.loft("collar", [(.775, -.003, 0, .043, .061, 2), (.786, -.003, 0, .039, .048, 2),
                          (.79, -.003, 0, .037, .043, 2)], shade=.77)


def legs(model):
    model.select("legs")
    for side, hip in [(-1, 10), (1, 13)]:
        knee, ankle = hip + 1, hip + 2
        across = side * .051
        thigh = [(.24, .012, *leg_section(.24), (hip, knee, .5)),
                 (.263, .01, *leg_section(.263), (hip, knee, .15)),
                 (.314, .008, *leg_section(.314), hip), (.363, .004, *leg_section(.363), hip),
                 (.401, -.002, .058, .05, hip), (.438, -.005, .061, .051, (hip, 1, .32)),
                 (.475, -.006, .049, .042, 1)]
        calf = [(.046, .001, .024, .022, ankle), (.073, -.002, *leg_section(.073), (knee, ankle, .2)),
                (.107, -.005, *leg_section(.107), knee), (.148, -.009, *leg_section(.148), knee),
                (.181, -.006, *leg_section(.181), knee), (.202, .003, *leg_section(.202), knee),
                (.224, .009, *leg_section(.224), (knee, hip, .25)), (.24, .012, *leg_section(.24), (hip, knee, .5))]
        if not model.fine:
            thigh = [thigh[index] for index in (0, 3, 5, 6)]
            calf = [calf[index] for index in (0, 4, 7)]
        else:
            calf.insert(1, (.052, .001, .0245, .022, ankle))
            thigh, calf = shape_rings(thigh, .019), shape_rings(calf, .019)
        tailoring = leg(side)

        def sculpt(x, y, z, a):
            x, z = leg_point(x, y, z, a, side)
            return tailoring(x, y, z, a) if model.fine else (x, z)

        # No internal caps at the knee. The shared loop has identical weights,
        # even where shorts change paint from fabric to skin.
        model.loft("lower", [(height, ahead, across, depth, width, joint) for height, ahead, depth, width, joint in thigh],
                   14 if model.fine else 6, sculpt=sculpt, cap_bottom=False)
        model.loft("shin", [(height, ahead, across, depth, width, joint) for height, ahead, depth, width, joint in calf],
                   14 if model.fine else 6, sculpt=sculpt, cap_top=False)
        if model.fine:
            shoes(model, across, ankle)
            continue
        model.loft("shoe", [(0, .032, across, .069, .03, ankle), (.014, .032, across, .071, .031, ankle),
                            (.029, .031, across, .067, .03, ankle), (.043, .012, across, .047, .029, ankle),
                            (.064, 0, across, .032, .027, ankle)], 6, .67)


def head(model):
    def face(y, z):
        def feature(height, half, side, spread):
            return math.exp(-((y - height) / half) ** 2 - ((abs(z) - side) / spread) ** 2)

        sockets = -.0052 * feature(.923, .012, .029, .019) + .0048 * feature(.937, .009, .026, .024)
        cheeks = .0048 * feature(.901, .018, .041, .021) + .003 * feature(.872, .017, .012, .023)
        cheeks -= .002 * feature(.877, .014, .047, .012)
        nose = .012 * feature(.908, .026, 0, .009) + .0115 * feature(.894, .008, 0, .0095)
        wings = .006 * feature(.89, .0057, .011, .005) - .0025 * feature(.883, .004, .006, .004)
        philtrum = .0014 * feature(.878, .006, .004, .0028) - .001 * feature(.878, .005, 0, .002)
        smile = .015 + (.89 - y) * .48
        fold = -.0013 * feature(.882, .013, smile, .0029) + .00085 * feature(.88, .013, smile + .005, .004)
        chin = .005 * feature(.847, .011, 0, .018) - .0009 * feature(.848, .006, 0, .004)
        return sockets + cheeks + nose + wings + philtrum + fold + chin - .002 * feature(.86, .004, 0, .012)

    model.select("head")
    rings = [(0, .42, .46), (.1, .7, .66), (.28, .9, .86), (.5, 1, .98),
             (.7, 1, 1), (.86, .9, .9), (.96, .6, .6), (1, .22, .22)]
    if model.fine:
        rings = [(0, .37, .31), (.042, .57, .47), (.105, .72, .62), (.16, .79, .72), (.2, .83, .78),
                 (.23, .86, .83), (.265, .89, .855), (.29, .91, .87), (.31, .92, .884), (.325, .925, .89),
                 (.34, .93, .90), (.355, .94, .907), (.37, .95, .916), (.39, .96, .926),
                 (.42, .97, .94), (.45, .984, .954), (.48, .995, .971), (.51, 1, .982), (.54, 1, .987),
                 (.57, 1, .99), (.61, 1, .994), (.65, 1, .997), (.7, 1, 1), (.79, .963, .967),
                 (.86, .9, .9), (.918, .78, .78), (.96, .6, .6), (.99, .33, .33), (1, .22, .22)]
        rings = [entry[:3] for entry in shape_rings([(*row, 3) for row in rings], .021)]
    model.loft("skin", [(.83 + .176 * level, .012 + (.5 - level) * .02, 0, .083 * depth, .074 * width, 3)
                        for level, depth, width in rings], 84 if model.fine else 10, .87, contour=face if model.fine else None,
               frontal=model.fine)
    for side in (-1, 1):
        model.oval("skin", (0, .912, side * .071), (.015, .024, .012), 3)
        if model.fine:
            model.oval("skin", (.002, .913, side * .081), (.008, .014, .003), 3, .65)
            rim = [(.01,.918), (.01,.925), (.006,.931), (-.003,.932), (-.01,.929), (-.013,.92),
                   (-.011,.909), (-.007,.9), (-.002,.895), (.003,.895)]
            model.cord("skin", [(x, y, side * .081) for x, y in rim], .0024, 3)
            model.cord("skin", [(-.002, .904, side * .084), (-.005, .916, side * .084),
                                (0, .924, side * .084), (.005, .925, side * .082)], .0018, 3)
            model.oval("skin", (.008, .909, side * .082), (.004, .005, .003), 3, .78)
        else:
            model.oval("eye", (.089, .921, side * .029), (.006, .009, .013), 3)
            model.cord("hair", [(.096, .94, side * .013), (.09, .944, side * .029), (.079, .941, side * .047)], .004, 3)
    if not model.fine:
        model.oval("skin", (.096, .901, 0), (.014, .018, .013), 3)
        model.cord("lips", [(.085, .875, -.021), (.091, .873, 0), (.085, .875, .021)], .004, 3)


def hats(model):
    for hat in ("brim", "cap", "beanie", "flatcap"):
        model.select(hat)
        height = .085 if hat == "beanie" else .065 if hat == "flatcap" else .074
        edge = .953 if hat != "beanie" or model.fine else .943
        model.loft("hat", [(edge, .006, 0, .098, .087, 3), (edge + height * .38, .005, 0, .098, .087, 3),
                           (edge + height * .75, .002, 0, .082, .073, 3),
                           (edge + height * .91, -.001, 0, .056, .054, 3),
                           (edge + height, -.003, 0, .022, .021, 3)], 24 if model.fine else 8)
        if hat == "beanie":
            if model.fine:
                model.loft("hat", [(edge - .003, .005, 0, .097, .085, 3), (edge, .005, 0, .103, .091, 3),
                                   (edge + .004, .005, 0, .104, .092, 3), (edge + .02, .005, 0, .104, .092, 3),
                                   (edge + .023, .005, 0, .103, .091, 3), (edge + .024, .005, 0, .097, .086, 3)],
                           112, shade=.86, sculpt=lambda x, y, z, a: (x * (1 + .009 * math.cos(40*a)),
                                                                    z * (1 + .009 * math.cos(40*a))))
            else:
                model.loft("hat", [(edge, .006, 0, .099, .089, 3), (edge + .021, .002, 0, .097, .087, 3)], shade=.82)
            model.oval("hat", (-.006, edge + height + .014, 0), (.023, .021, .024), 3)
        else:
            radius = .144 if hat == "brim" else .062 if hat == "cap" else .048
            center = 0 if hat == "brim" else .077
            wide = .138 if hat == "brim" else .077
            model.loft("hat", [(edge - .006, center, 0, radius, wide, 3), (edge, center, 0, radius, wide, 3)], shade=.9)


def pleats(x, y, z, angle):
    fall = max(0, .43 - y)
    fold = fall * (.03 * math.sin(9 * angle + y * 4) + .016 * math.sin(6 * angle))
    return x + math.cos(angle) * fold, z + math.sin(angle) * fold


def garments(model):
    def drape(across):
        return (10, 13, min(1, max(0, .5 + across * 4.8)))

    def hip(across):
        return (1, 13 if across > 0 else 10, .36 * min(1, abs(across) / .062))

    model.select("waist")
    model.loft("lower", [(.391, -.006, 0, .045, .056, 1), (.41, -.008, 0, .066, .096, 1),
                         (.435, -.006, 0, .079, .108, 1), (.452, -.004, 0, .08, .107, 1),
                         (.475, .001, 0, .075, .105, 1)], exponent=.86)
    model.loft("belt", [(.46, 0, 0, .08, .108, 1), (.477, .001, 0, .077, .107, 1)], exponent=.88)
    if model.fine:
        model.loft("button", [(.462, .08, 0, .003, .012, 1), (.476, .079, 0, .003, .012, 1)], 8, .38)
    model.select("untucked")
    model.loft("lower", [(.391, -.006, 0, .045, .056, 1), (.41, -.008, 0, .066, .096, 1),
                         (.435, -.006, 0, .079, .108, 1), (.468, -.004, 0, .074, .1, 1)], exponent=.86)
    edge = [(.456, -.002, 0, .087, .112, 1), (.466, -.002, 0, .087, .112, 1)]
    model.loft("top", edge, 24 if model.fine else 8, .83, .78)
    for name, end in [("dress", .213), ("skirt", .257), ("coat", .32), ("jacket", .427)]:
        model.select(name)
        jacket = name == "jacket"
        hem = [(.427, -.003, 0, .094, .117, 1)] if jacket else [
            (end, 0, 0, .124, .132, drape), (end + .01, 0, 0, .122, .131, drape),
            (.342, 0, 0, .13, .121, hip), (.386, 0, 0, .124, .119, hip),
            (.421, -.002, 0, .11, .116, 1)]
        waist = [(.442, -.002, 0, .09, .115, 1), (.476, .002, 0, .086, .111, 1),
                 (.507, .004, 0, .081, .105, (1, 2, .3))]
        model.loft(name, hem + waist, 36 if model.fine else 10, .78,
                   sculpt=pleats if model.fine and not jacket else None)
        model.loft(name, [(.499, .004, 0, .083, .107, (1, 2, .24)), (.519, .004, 0, .081, .101, (1, 2, .38))],
                   28 if model.fine else 10, .78, .82)
        if name in ("coat", "jacket"):
            for side in (-1, 1):
                model.cord("lapel", [(.075, .594, 0), (.092, .68, side * .027), (.069, .729, side * .05),
                                     (.035, .767, side * .054)], .012, 2)
            if model.fine:
                for height in (.548, .59, .632):
                    model.oval("button", (.081, height, .002), (.004, .006, .006), 2)
    model.select("hoodie")
    model.oval("top", (-.057, .748, 0), (.058, .07, .086), 2, .87)
    for side in (-1, 1):
        model.cord("tie", [(.04, .781, .018 * side), (.079, .722, .021 * side), (.095, .653, .023 * side)], .003, 2)
    model.select("apron")
    model.loft("tie", [(.482, .001, 0, .082, .111, 1), (.506, .004, 0, .082, .103, 1)])
    model.loft("apron", [(.303, .088, 0, .007, .094, drape), (.42, .087, 0, .007, .104, 1),
                         (.495, .083, 0, .006, .096, 1)], exponent=.36)
    model.loft("tie", [(.35, .094, .038, .004, .035, (1, 13, .4)), (.405, .093, .038, .005, .035, 1)], exponent=.35)


def handbag(model):
    model.select("shoulder")
    across = -.159
    shell = [(.43, .037, .013), (.433, .049, .019), (.438, .055, .022), (.447, .059, .024),
             (.462, .06, .0245), (.485, .058, .022), (.505, .054, .018), (.515, .05, .013)]
    if not model.fine:
        shell = [shell[i] for i in (0, 2, 4, 7)]
    model.loft("bag", [(y, 0, across, x, z, 16) for y, x, z in shell], 24 if model.fine else 8, .64)
    if model.fine:
        model.loft("bag", [(.477, 0, -.181, .016, .003, 16), (.481, 0, -.181, .035, .004, 16),
                           (.495, 0, -.178, .048, .005, 16), (.513, 0, -.17, .049, .006, 16),
                           (.517, 0, across, .048, .013, 16)], 20, .8, .85)
        model.oval("button", (0, .481, -.185), (.0065, .005, .0025), 16)

    def strap(height):
        if height > .727:
            return 2
        if height < .6:
            return 16
        return (2, 16, (.727 - height) / .127)

    path = [(-.046, .507, -.167), (-.053, .592, -.171), (-.054, .66, -.163),
            (-.051, .707, -.142), (-.043, .74, -.114), (-.035, .756, -.105),
            (-.024, .766, -.101), (-.014, .77, -.1), (-.005, .771, -.099),
            (.005, .77, -.1), (.015, .766, -.101), (.025, .756, -.106),
            (.033, .74, -.114), (.041, .707, -.142), (.048, .66, -.163),
            (.049, .592, -.171), (.046, .507, -.167)]
    model.cord("strap", path if model.fine else path[::2], .0038, strap)


def bags(model):
    handbag(model)
    for bag in ("tote", "briefcase"):
        model.select(bag)
        joint, top, across, ahead = 6, .327, -.118, .022
        low = top - (.152 if bag == "tote" else .123)
        width = .098 if bag == "briefcase" else .078
        model.loft("bag", [(low, ahead, across, width * .88, .024, joint), (low + .012, ahead, across, width, .03, joint),
                           (top - .01, ahead, across, width, .027, joint), (top, ahead, across, width * .92, .024, joint)],
                   16 if model.fine else 6, .37)
        model.loft("bag", [(top - .046, ahead, across - .027, width * .91, .004, joint),
                           (top, ahead, across - .023, width * .91, .005, joint)], 8, .4, .75)
        model.oval("button", (ahead, top - .041, across - .032), (.01, .006, .003), joint)
        path = [(-.022, top - .005, across), (-.012, .365, across), (.01, .381, across),
                (.04, .381, across), (.062, top - .005, across)]
        model.cord("strap", path, .0065, joint)
    model.select("backpack")
    model.loft("bag", [(.519, -.116, 0, .047, .08, 2), (.549, -.119, 0, .056, .087, 2),
                       (.684, -.119, 0, .053, .087, 2), (.729, -.109, 0, .035, .066, 2)], exponent=.65)
    for side in (-1, 1):
        model.cord("strap", [(-.109, .709, side * .061), (-.044, .76, side * .078),
                             (0, .779, side * .076), (.056, .728, side * .081),
                             (.071, .653, side * .082), (.01, .593, side * .098), (-.11, .562, side * .066)], .01, 2)


def quilt(model):
    model.select("quilt")
    model.loft("top", [(-.612, .061, 0, .061, .147, 1), (-.556, .073, 0, .073, .176, 1),
                       (-.456, .088, 0, .088, .185, 1), (-.289, .099, 0, .099, .191, 1),
                       (-.146, .086, 0, .086, .185, (1, 2, .5)), (.032, .106, 0, .106, .179, 2),
                       (.13, .15, 0, .066, .161, 2), (.212, .159, 0, .057, .123, 2)], exponent=.69, axis="x")
    model.loft("tie", [(.168, .159, 0, .064, .149, 2), (.218, .159, 0, .06, .124, 2)], exponent=.69, axis="x")
    model.loft("skin", [(.206, .162, 0, .041, .041, 2), (.301, .172, 0, .037, .034, 3)], axis="x")


def main():
    directory = Path(__file__).parent.parent / "src/worlds/shared/three/bodies"
    rig = armature()
    for fine, level in [(False, "mid"), (True, "near")]:
        model = Model(rig, fine)
        for kind in ("woman", "man", "elder", "child"):
            torso(model, kind)
        arms(model)
        if model.fine:
            arms(model, True)
        legs(model)
        figures(model)
        bare_arms(model)
        head(model)
        hats(model)
        garments(model)
        bags(model)
        quilt(model)
        path = directory / ("people-" + level + ".glb")
        write_glb(path, list(model.meshes.items()), {"joints": JOINTS, "builds": BUILDS}, generator="noopolis blender/build_people.py")
        if fine:
            subprocess.run(["node", str(Path(__file__).parent.parent / "scripts/pack-people.mjs"), str(path)], check=True)
        print(level, path.stat().st_size, {name: sum(len(part[3]) for part in pieces) for name, pieces in model.meshes.items()})


main()
