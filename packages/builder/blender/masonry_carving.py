"""Street-facing groups, arranged in the east porch field."""
def east_scene(figures, side, base: float) -> None:
    """The standing figure, kneeling pair and two low groups either side, all bonded into the field."""
    mid = side.length / 2
    for at, kind, height, count, turn, width in (
        (0.42, "mantle", 3.14, 1090, -0.16, 0.98),
        (2.05, "seated", 2.22, 645, -0.11, 1.0),
        (-1.88, "reaching", 1.84, 450, 0, 1.13),
        (-4.65, "seated", 1.77, 590, 0.14, 1.2),
        (4.38, "resting", 1.73, 440, 0, 1.08),
        (-6.77, "reaching", 1.16, 300, 0, 1.08),
        (6.98, "resting", 1.04, 300, 0, 1.16),
    ):
        # The seated shoulder leans back. Bring it out of the field but leave the plinth embedded.
        u, v, _ = side.point(mid + at, 0, 0.195 if kind == "seated" else 0.076)
        figures.put(kind, u, v, base, turn, height, "relief", count, width, 0.53)


def theatre_scene(figures, side, base: float, upper=False) -> None:
    """The theatre fields: a tall central group, then leaning and reclining figures at the ends."""
    mid = side.length / 2
    # Leave the five portraits of the fountain out of the reliefs. The side groups grow towards the apex.
    group = (
        ("resting", -9.45, .49, 1.65), ("reaching", -8.24, .81, 1.08), ("seated", -6.71, 1.06, 1.5),
        ("reaching", -5.14, 1.34, .94), ("mantle", -3.51, 1.59, 1.74), ("raised", -1.84, 1.84, 1.69),
        ("rider" if upper else "mantle", 0., 2.19, 1.56), ("book", 1.73, 1.88, 1.56),
        ("seated", 3.34, 1.54, 1.53), ("resting", 5.19, 1.29, 1.12), ("book", 6.67, 1.02, 2.08),
        ("reaching", 8.04, .81, 1.09), ("resting", 9.41, .5, 1.74),
    )
    for kind, offset, tall, width in group:
        u, v, _ = side.point(mid + offset * (1.14 if upper else 1), 0, .09)
        height = tall * (1.21 if upper else 1) / (1.24 if kind == "raised" else 1)
        turn = 0 if kind in ("reaching", "resting") else (.13 if offset < 0 else -.12)
        figures.put(kind, u, v, base + .12, turn, height, "relief", 168, width, .44)
