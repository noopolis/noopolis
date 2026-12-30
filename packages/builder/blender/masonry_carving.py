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
    poses = ("resting", "tablet", "reaching", "mantle", "raised", "rider" if upper else "mantle",
             "book", "mantle", "resting", "drama", "reaching")
    for i, (kind, offset, tall) in enumerate(zip(poses, (-8.1, -6.3, -4.7, -3.2, -1.6, 0, 1.55, 3.14, 4.7, 6.3, 8.1),
                                                (.78, 1.01, 1.34, 1.56, 1.79, 2.12, 1.86, 1.58, 1.32, 1.03, .76))):
        u, v, _ = side.point(mid + offset * (1.14 if upper else 1), 0, .09)
        flat = kind in ("reaching", "resting")
        height = tall * (1.21 if upper else 1) / (1.24 if kind == "raised" else 1)
        turn = 0 if flat else (.13 if i < 5 else -.12)
        figures.put(kind, u, v, base + .12, turn, height, "relief", 145, .84 if flat else 1.38, .44)
