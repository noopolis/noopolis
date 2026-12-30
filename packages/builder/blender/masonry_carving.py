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
