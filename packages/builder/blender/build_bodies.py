"""Build the near animal skins and a shared set of decimated crowd silhouettes."""
import math
import os
import sys
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from quadrupeds import SPECIES, fitted
from canine import pet
from equine import horse
from body_glb import write_glb
from body_mesh import Skin


def arg(name, fallback):
    for value in sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []:
        if value.startswith("--"+name+"="):
            return value.split("=", 1)[1]
    return fallback


def fields(skin, part, point):
    """Continuous coat gradient and pigment masks, stored on the control surface."""
    x,y,z = point
    fit = skin.fit
    leg = fit["paw"]*1.07 if skin.low else fit["leg"]
    depth = fit["depth"]
    height = (y-leg)/depth
    shade = .98
    under = max(0,min(1,1-height))
    if part in ("body","neck","leg"):
        shade = 1.065-.15*max(0,min(1,height))
    if part == "ear":
        shade = .806
    if part == "tail":
        shade = .881
    if part == "head":
        under = .43
        if skin.name in ("corgi", "husky") and not skin.low:
            under = min(1,max(0,.63+(fit["withers"]+fit["skull"]*.31-y)*4+.08*math.cos(44*z)))
    if part == "foot":
        under = 1
    patches = .55+.24*math.sin(13*x+11*z)+.187*math.cos(14*y-7*z)
    pattern = 0
    if skin.name == "cat":
        phase = y*6 if part=="tail" or (part in ("leg","foot") and y<leg) else z*13 if part == "head" else x*6.8+z*.83
        pattern = .5+.5*math.cos(math.tau*phase+math.sin(13*y+6*z))
    if skin.name == "dalmatian":
        # Regularly distributed spots with displaced centres. The midline wraps over the back.
        column, row = x*9.4, (y+abs(z)*.46)*9.4
        u = column-.24*math.sin(row*1.62)
        v = row-.23*math.sin(column*2.7)
        pattern = 1-min(1,math.hypot(u-round(u),v-round(v))/.43)
    return shade/1.3, pattern, patches, under


def build(name, directory):
    fit = fitted(name)
    meshes, far = [], []
    for pose in ("standing","lying","sleeping"):
        for near in (True,False):
            skin = Skin(fit, pose, near)
            (horse if name == "horse" else pet)(skin)
            prims = skin.export(fields)
            count = sum(len(part[3]) for part in prims)
            if not near and count >= 420:
                raise ValueError(f"{name}/{pose} over budget at {count} triangles")
            if near:
                meshes.append((pose+"/near",prims))
            else:
                far.append((name+"/"+pose+"/mid",prims))
    extras = {"scale": fit["scale"], "legs": round(fit["leg"],4)}
    size = write_glb(os.path.join(directory,name+".glb"),meshes,extras)
    print(name, extras, size)
    return far, extras


def main():
    directory = os.path.abspath(arg("out", os.path.join(HERE, "..", "src", "worlds", "shared", "three", "bodies")))
    os.makedirs(directory, exist_ok=True)
    only = [name for name in arg("only", "").split(",") if name]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    far, sizes = [], {}
    for name in SPECIES:
        if only and name not in only:
            continue
        meshes, extras = build(name, directory)
        far += meshes
        sizes[name] = extras
    if not only:
        print("far", write_glb(os.path.join(directory, "far.glb"), far, {"bodies": sizes}))


main()
