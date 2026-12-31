"""Build selectable service vehicles in the same format as the street fleet."""
from pathlib import Path
import json
import sys
import subprocess
import tempfile

HERE=Path(__file__).parent
sys.path.insert(0,str(HERE))
from fleet_mesh import Model
from body_glb import write_glb
from service_trucks import ambulance, flatbed
from service_parts import aluminium, steel, rim, chrome, coal, seal

LEVELS=("far","mid","near","close")


def build(name, level, out, scratch):
    m=Model(level in ("close","near"))
    m.detail=LEVELS.index(level)
    if name=="berlin-police":
        from service_patrol import patrol
        wheels=patrol(m,scratch,level)
    else:
        wheels={"new-york-ambulance":ambulance,"flatbed":flatbed}[name](m,scratch,level)
    meshes=[piece.export(key) for key,piece in {"body":m,**wheels}.items()]
    finishes={steel:(.36,.74),rim:(.32,.68),aluminium:(.38,.69),chrome:(.22,.84),
              seal:(.78,.02),coal:(.68,.04),"cabglass":(.13,.21)}
    for _,parts in meshes:
        for label,_,fields,_ in parts:
            finish=finishes.get(label.split("|")[0])
            if finish:
                fields[:]=[(u,v,*finish) for u,v,_,_ in fields]
    if m.near:
        subprocess.run(["node",str(HERE.parent/"src/worlds/shared/three/service-crew.ts"),str(scratch),name,level],check=True)
        meshes.extend(json.loads((scratch/"crew.json").read_text()))
    extras={"seats":{"body":m.seats},"wheels":{"body":m.wheels}}
    count=sum(len(part[3]) for _,parts in meshes for part in parts)
    path=out/(name+"-"+level+".glb")
    raw=scratch/path.name
    write_glb(raw,meshes,extras,reach=6,generator="noopolis blender/build_service.py")
    subprocess.run(["node",str(HERE.parent/"scripts/pack-service.ts"),str(raw),str(path)],check=True)
    total=path.stat().st_size
    print(path.name,count,"triangles",total,"bytes",flush=True)
    if total > (700 if level=="close" else 300)*1024:
        raise ValueError(f"{name} {level} exceeds the fleet budget")


if __name__=="__main__":
    args=dict(arg[2:].split("=",1) for arg in sys.argv[sys.argv.index("--")+1:])
    out=Path(args.get("out",HERE.parent/"src/worlds/shared/three/vehicles/service"))
    out.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for name in args.get("only","berlin-police,new-york-ambulance,flatbed").split(","):
            for level in args.get("levels",",".join(LEVELS)).split(","):
                build(name,level,out,Path(tmp))
