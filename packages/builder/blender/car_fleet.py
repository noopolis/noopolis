"""Interior hard points in metres. The seat tracks, glass openings, roof sections and load floors belong to the body.
The wheel, controls and seat frames keep their own dimensions, even in a short two-seater."""
from types import SimpleNamespace

import numpy as np


def cabin(style, width, axles, tyres, front, rear, sill, roof, posts, screen, lights, tail, **options):
    half, across, wall = width
    floor, x, y, z, wheel_y, wheel_z = front
    # (distance ahead, height of waist, glass half width), then (distance ahead, centre and side heights, half width).
    belt = [(a, b) for a, b, _ in sill]
    panes = [(a, b) for a, _, b in sill]
    middle, side, wide = ([(row[0], row[i]) for row in roof] for i in (1, 2, 3))
    def edge(z, top):
        if top:
            return (np.interp(z, *zip(*wide)), np.interp(z, *zip(*side)), z)
        return (np.interp(z, *zip(*panes)) - .014, np.interp(z, *zip(*belt)), z)
    def pillar(a, b, c, d):
        return ([edge(a, True), edge(b, False)], [edge(c, True), edge(d, False)])
    a, b, last = posts
    post_a = ([edge(roof[-1][0], True), screen], [edge(a[0], True), edge(a[1], False)])
    post_b = pillar(*b)
    post_c = pillar(*last)
    guide_z = (b[1] + b[3]) / 2
    under = roof[-1][1]
    bench_half, by, bz, depth, back, angle, shelf_y, end = rear or (.0, .0, -.8, .0, .0, 0, .0, .0)
    shelf = (bz - .05 - np.sin(np.deg2rad(angle)) * back - .065, end)
    guide_y = np.interp(guide_z, *zip(*belt)) + .205
    return SimpleNamespace(
        style=style, rear=bool(rear), body_half=half, widen=across / half, wall=wall, floor=floor,
        hub_front=axles[0], hub_rear=axles[1], tyre_r=tyres[0], tyre_w=tyres[1], rim_r=tyres[2],
        seat_x=x, seat_y=y, seat_z=z, wheel=(x, wheel_y, wheel_z), wheel_r=.181, wheel_lean=22,
        pedal_z=wheel_z + .395, gear_z=wheel_z - .025, brake_z=wheel_z - .34, driven=False,
        bench_half=bench_half, bench_y=by, bench_z=bz, bench_long=depth, bench_high=back, bench_lean=angle,
        belt=belt, glass_x=panes, door=(b[1], a[1]), quarter=(sill[0][0], b[3]),
        roof_mid=middle, roof_side=side, roof_half=wide, mirror=(0, under - .102, roof[-1][0] + .009),
        post_in=.018, post_a=post_a, post_b=post_b, post_c=post_c,
        guide=(edge(guide_z, False)[0] - (.14 if style == "luxury" else .12), guide_y, guide_z), rear_guide=(bench_half - .065, by + .50, bz - .30),
        shelf=shelf, shelf_y=shelf_y, screen=screen, lamp_bowls=lights, tail_fields=tail, **options)


# Body half width in the source, actual half width and inside of door. Axles are half track and z, front first.
# Front: floor, seat x/y/z, wheel y/z. Rear: half width, y/z, cushion depth, back, rake, load cover height and end.
# Posts: front side pane edge, both edges of B and of last post, from the roof down to the belt.
FLEET = {
    "estate-mid": cabin(
        "touring", (.806, .900, .758), ((.772, 1.458), (.774, -1.356)), (.320, .202, .203),
        (.249, .393, .533, -.055, .958, .509), (.638, .542, -.987, .462, .502, 21, .955, -2.175),
        [(-2.04, 1.044, .735), (-1.20, 1.010, .783), (-.30, .984, .797), (.64, .945, .785)],
        [(-2.11, 1.361, 1.318, .566), (-1.74, 1.403, 1.345, .598), (-.58, 1.417, 1.350, .607), (.02, 1.393, 1.337, .604), (.30, 1.343, 1.312, .570)],
        ((.165, .707), (-.243, -.240, -.336, -.337), (-1.97, -2.04, -2.12, -2.185)), (.714, .958, .997),
        ((.475, .044, .661), (.611, .049, .658), (.733, .036, .661)), ((.714, .787), (1.092, 1.199)), lens="car_headlight", spokes=7),
    "suv-compact-a": cabin(
        "crossover", (.814, .925, .786), ((.788, 1.270), (.788, -1.373)), (.356, .225, .229),
        (.345, .408, .669, -.072, 1.095, .464), (.646, .674, -1.025, .470, .52, 23, 1.103, -1.93),
        [(-1.587, 1.305, .739), (-1.22, 1.256, .775), (-.97, 1.215, .803), (-.34, 1.174, .824), (.60, 1.117, .814)],
        [(-1.64, 1.468, 1.438, .575), (-1.25, 1.511, 1.469, .644), (-.61, 1.554, 1.506, .659), (-.09, 1.558, 1.506, .659), (.23, 1.509, 1.485, .610)],
        ((.077, .655), (-.264, -.268, -.363, -.371), (-1.155, -1.457, -1.63, -1.79)), (.745, 1.130, .956),
        ((.545, .041, .889), (.661, .040, .894), (.791, .027, .909)), ((1.021, 1.063),), lens="car_glass", spokes=5),
    "estate-compact": cabin(
        "touring", (.86, .873, .692), ((.743, 1.366), (.742, -1.303)), (.326, .202, .194),
        (.263, .353, .508, -.08, .919, .461), (.591, .504, -.961, .444, .48, 23, .95, -2.046),
        [(-1.78, 1.018, .674), (-1.09, 1.012, .697), (-.28, .978, .714), (.801, .912, .703)],
        [(-1.681, 1.335, 1.29, .458), (-1.33, 1.386, 1.339, .482), (-.49, 1.398, 1.348, .496), (.262, 1.326, 1.299, .466)],
        ((.141, .78), (-.239, -.227, -.326, -.318), (-1.591, -1.74, -1.759, -1.967)), (.648, .91, .926),
        ((.421, .041, .642), (.536, .044, .642), (.681, .031, .651)), ((.786, .833),), lens="car_headlight", spokes=6),
    "suv-compact-b": cabin(
        "luxury", (.825, .94, .764), ((.800, 1.425), (.796, -1.319)), (.371, .231, .241),
        (.341, .397, .649, .034, 1.084, .571), (.616, .668, -.971, .465, .519, 22, 1.074, -1.956),
        [(-1.62, 1.196, .732), (-1.01, 1.167, .772), (-.22, 1.123, .792), (.79, 1.083, .765)],
        [(-1.659, 1.454, 1.402, .549), (-1.281, 1.52, 1.466, .603), (-.574, 1.565, 1.505, .615), (.34, 1.503, 1.452, .598)],
        ((.212, .739), (-.178, -.186, -.253, -.268), (-1.445, -1.597, -1.68, -1.826)), (.703, 1.106, .958),
        ((.522, .038, .845), (.623, .044, .85), (.75, .029, .866)), ((.963, .995),), lens="car_glass", spokes=8),
    "hatch-compact-a": cabin(
        "round", (.770, .840, .664), ((.709, 1.23), (.712, -1.346)), (.321, .188, .194),
        (.249, .343, .489, -.196, .929, .347), (.573, .49, -.999, .435, .448, 22, .933, -1.554),
        [(-1.48, 1.014, .641), (-.96, 1.013, .663), (-.39, .998, .674), (.53, .978, .657)],
        [(-1.36, 1.292, 1.265, .457), (-.914, 1.365, 1.318, .479), (-.306, 1.366, 1.321, .487), (.278, 1.31, 1.28, .469)],
        ((.18, .546), (-.479, -.47, -.567, -.553), (-1.205, -1.42, -1.349, -1.56)), (.579, .943, .701),
        ((.542, .042, .702), (.636, .042, .76), (.694, .021, .719)), ((.794, .835),), lens="car_headlight", spokes=6),
    "hatch-city": cabin(
        "city", (.686, .78, .659), ((.658, .94), (.663, -.915)), (.279, .169, .171),
        (.257, .336, .542, -.299, .976, .219), None,
        [(-.84, 1.092, .635), (-.39, 1.053, .67), (.49, .99, .642)],
        [(-.94, 1.353, 1.286, .47), (-.626, 1.409, 1.357, .486), (-.182, 1.458, 1.404, .502), (.216, 1.392, 1.361, .472)],
        ((.119, .467), (-.381, -.389, -.451, -.478), (-.632, -.66, -.957, -1.103)), (.553, .99, .774),
        ((.383, .042, .758), (.49, .039, .779), (.578, .026, .817)), ((.812, .846),), lens="car_glass", spokes=4),
    "van-delivery-a": cabin(
        "delivery", (.831, .985, .847), ((.824, 1.748), (.824, -1.388)), (.341, .217, .217),
        (.507, .444, .942, .924, 1.329, 1.404), None,
        [(.423, 1.319, .865), (.66, 1.283, .891), (1.14, 1.263, .91), (1.42, 1.228, .883)],
        [(.419, 2.096, 2.023, .736), (.743, 2.131, 2.01, .763), (1.072, 1.963, 1.895, .759), (1.203, 1.872, 1.819, .752)],
        ((1.136, 1.409), (.646, .645, .539, .546), (.454, .453, .412, .412)), (.828, 1.313, 1.726),
        ((.63, .065, .848), (.748, .045, .891), (.831, .033, .963)), ((.644, .739),), lens="car_glass", spokes=6),
}
