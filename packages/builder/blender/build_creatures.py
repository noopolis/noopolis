import os
import sys
from pathlib import Path

import bpy

here = Path(__file__).resolve().parent
sys.path.insert(0, os.fspath(here))
import automata
import machines
import plumage
from creature_mesh import bake

bpy.ops.wm.read_factory_settings(use_empty=True)
directory = here.parent / "src/worlds/shared/three/bodies"
bake(directory, "robot", machines.models)
bake(directory, "birds", plumage.models)
bake(directory, "automata", automata.models)
