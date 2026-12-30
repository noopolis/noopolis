"""Write the three distance levels of a stamped body. Pack each with street-car-glb.ts distance.
The near file becomes the input to the usual cabin build, so doors and screens stay in register."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_cars import argument, lay_out  # noqa: E402
from car_mesh import box  # noqa: E402
from car_panels import ends, greenhouse, hardware, panels, wheels  # noqa: E402
from car_sections import SECTIONS  # noqa: E402


def skin(c, detail):
    parts = panels(c, detail) + greenhouse(c, detail) + ends(c, detail) + hardware(c, detail) + wheels(c, detail)
    if detail:
        for x in (-c.seat_x, c.seat_x):
            for y, z, width, tall in ((c.seat_y + .225, c.seat_z, .458, .465), (c.seat_y + .549, c.seat_z - .092, .27, .165)):
                m = box((width, tall, .11), min(.043, tall / 4), "car_interior", detail).turn("x", -16)
                parts.append(m.at(x, y, z))
        parts.append(box((2 * c.wall, .255, .318), .044, "car_interior", detail).at(0, c.wheel[1] - .12, c.wheel[2] + .395))
    return parts


if __name__ == "__main__":
    car = argument("car")
    for level, distance in enumerate(("far", "mid", "near")):
        data = lay_out(skin(SECTIONS[car], level))
        with open(os.path.join(argument("out"), car + "-" + distance + ".json"), "w") as file:
            json.dump({"hubs": [], "groups": {"whole": data}}, file)
