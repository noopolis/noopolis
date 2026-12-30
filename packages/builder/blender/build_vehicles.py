import json
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True

from body_glb import write_glb
import fleet_br481
import fleet_line6
import fleet_ns_sng
from br481_cab import rail_wheel
from fleet_mesh import wheel_model
from fleet_rescue import ambulances, rescue
from fleet_heritage import houseboat, wagon
from fleet_street import boat, car
from fleet_amsterdam import two_wheeler, touring
from fleet_transit import coach, door, pantograph


def dimensions():
    script = """
import { TRANSIT_SETS } from './src/worlds/engines/street/three/transit-sets.ts';
import { TRAIN_SETS } from './src/worlds/engines/street/three/train-sets.ts';
import { VEHICLE_SIZES, MODEL_PER_METRE } from './src/worlds/shared/layout/vehicle-sizes.ts';
import { personalSaddles } from './src/worlds/shared/three/personal-vehicle-models.ts';
console.log(JSON.stringify([{...TRAIN_SETS,...TRANSIT_SETS}, VEHICLE_SIZES, MODEL_PER_METRE,personalSaddles]));
"""
    return json.loads(subprocess.check_output(["node","--conditions=noopolis-source","--input-type=module","-e",script],
                                              cwd=HERE.parent))


def bus_spec(name, size, colour, trim, skirt, display):
    high, double = name=="colectivo", name=="double-decker-bus"
    mini, nyc = name=="at-minibus", name=="nyc-bus"
    half = size["length"]/2
    floor = .98 if high else .34
    roof = size["height"]
    axles = [3.25,-2.72] if nyc else [half-(1.4 if mini else 2.53),-half+(1.6 if mini else 3.28)]+([-half+1.79] if double else [])
    doorways = [-.35,4.72] if nyc else [half-1.11] if mini else [-1.1,4.87] if high else [-half+1.75,.1,half-1.19]
    livery = dict(body=colour,nose="#1944a2",door="#183982",roof=colour,band=trim,brow=colour,foot=skirt,stripe=None) if nyc else dict(
        body=colour,door="#323638",roof="#dadde0",band=trim,brow=trim,foot=skirt,
        stripe=dict(color=trim,y=1.16 if high else .69,h=.16 if high else .083))
    return dict(model=name,bus=True,nyc=nyc,dynamicDisplay=True,display=display,cab=half*2,width=size["width"],height=roof,
                underside=.29,floor=floor,pitch=1.44,pillar=.112,doorHeight=1.91 if high else 1.94,
                doorWidth=1.08 if mini else 1.18 if nyc else 1.23,nose=.43,axles=axles,
                rows=[[.91,1.98],[2.68,3.71]] if double else [[1.55 if high else .99,roof-.46]],
                doorways=doorways,livery=livery)


def build():
    trains,sizes,unit,saddles = dimensions()
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    output = HERE.parent/"src/worlds/shared/three/vehicles"
    only = None
    for option in args:
        if option.startswith("--out="):
            output = Path(option[6:])
        elif option.startswith("--only="):
            only = option[7:].split(",")
    output.mkdir(parents=True,exist_ok=True)
    if not only or "houseboat" in only:
        houseboat(output/"houseboat.json")
    for name, config in {
        "bus": ("ink","#202c3c","#18539d",12),
        "nyc-bus": ("#13347c","#151d23","#20252a",12),
        "colectivo": ("ink","#f6edce","#303942",12),
        "double-decker-bus": ("#f0bc1b","#202226","#838990",12),
        "at-bus": ("#e6e9e9","#264778","#365384",12),
        "at-minibus": ("#f4ebdf","#b33526","#864236",12),
        "ratp-bus": ("#f0f3f1","#00a28e","#00a28e",12)
    }.items():
        size = sizes.get(name,sizes["bus"]) if name!="at-minibus" else dict(length=7.6,width=2.15,height=2.87)
        trains[name] = bus_spec(name,size,*config)
    trains["sirio-tram"] = dict(trains["gvb-15g"],model="sirio-tram",cab=7.6,middle=5.56,
        livery=dict(trains["gvb-15g"]["livery"],foot="#b44430",body="#e7e5dd"))
    for tram_name in ("gvb-15g","bvg-flexity","sirio-tram"):
        trains[tram_name] = dict(trains[tram_name],dynamicDisplay=True)
    trains["ratp-line6"] = trains["ratp-metro"]
    trains["ratp-metro"] = dict(trains["bvg-ik"],model="ratp-metro",cab=15.1,middle=15.1,
        livery=dict(trains["bvg-ik"]["livery"],body="#dde2e4",door="#20a997",foot="#15a790",nose="#f0f1f0"))
    trains["jr-e231-sobu"] = dict(trains["jr-e233"],model="jr-e231-sobu",
        livery=dict(trains["jr-e233"]["livery"],stripe=dict(color="#f4cc22",y=1.18,h=.32),nose="#f4cc22"))
    # The sets of the detailed Berlin Hauptbahnhof: rounded cabs alone, and the whole ICE with steps at its doors
    for name in ("db-ice-3neo","db-twindexx","odeg-desiro-hc"):
        trains[name+"-rounded"] = dict(trains[name],model=name+"-rounded",rounded=True,steps=name=="db-ice-3neo",cabs=name!="db-ice-3neo")
    trains["ns-sng-detailed"] = dict(trains["ns-sng"])
    displays = {"gvb-15g":8,"subte-200":15}
    for name,spec in trains.items():
        prefix = name.split("-")[0]
        display = {"bvg":10,"jr":13,"ratp":14,"sncf":14}.get(prefix,12)
        spec.setdefault("display",displays.get(name,display))
    sizes["tall-taxi"] = dict(sizes["taxi"],height=1.6)
    sizes["cab-over"] = dict(sizes["van"],length=5.4)
    saddles["bicycle"] = [-.13,.658]
    def save(name, near, pieces, extras):
        if near:
            wheels = {}
            for part in pieces.values():
                for axle in part.wheels:
                    wheels[tuple(axle[3:])] = None
            build_wheel = rail_wheel if name in ("sbahn-br481","ns-sng-detailed") else wheel_model
            for index, key in enumerate(wheels):
                pieces["wheel"+str(index)] = build_wheel(*key)
                wheels[key] = index
            for part in pieces.values():
                for axle in part.wheels:
                    axle.append(wheels[tuple(axle[3:])])
        displays = getattr(pieces.get("cab"), "displays", None)
        if displays and near:
            extras["displays"] = displays
        extras["seats"] = {key:part.seats for key,part in pieces.items() if part.seats}
        extras["wheels"] = {key:part.wheels for key,part in pieces.items() if part.wheels and near}
        meshes = [piece.export(key) for key,piece in pieces.items()]
        count = sum(len(part[3]) for _,parts in meshes for part in parts)
        path = output/(name+("-near" if near else "-far")+".glb")
        total = write_glb(path,meshes,extras,reach=20,generator="noopolis blender/build_vehicles.py")
        print(path.name,count,"triangles",total,"bytes")
    for near in (False,True):
        for name,base in (("bakfiets-family","cargo-bike"), ("bakfiets-freight","cargo-bike"), ("motorcycle","moped"), ("touring",None)):
            if not only or name in only:
                piece = two_wheeler(name,[x/unit for x in saddles[base]],near) if base else touring(near)
                save(name,near,{"body":piece},{})
        for city in ambulances:
            for service in ("ambulance","police"):
                name = city+"-"+service
                if not only or name in only:
                    save(name,near,{"body":rescue(city,service=="ambulance",sizes,near)},{})
        for name,spec in trains.items():
            if only and name not in only:
                continue
            kit = {"sbahn-br481":fleet_br481,"ratp-line6":fleet_line6,"ns-sng-detailed":fleet_ns_sng}.get(name)
            car, leaf = (kit.coach, kit.door) if kit else (coach, door)
            parts = {"cab":car(spec,True,near),"door":leaf(spec,near)}
            if not spec.get("bus") and not spec.get("cabs"):
                parts["middle"] = car(spec,False,near)
                if spec["pantographs"]:
                    parts["up"] = pantograph(spec,True,near)
                    parts["down"] = pantograph(spec,False,near)
            offset = spec["cab"]/2-spec.get("doorInset",0)
            doors = [0] if spec.get("centreDoors") else [-offset,0,offset] if spec.get("doors")==3 else [-offset,offset] if spec.get("doors")==2 else [-offset]
            doors = [point for point in doors if point+spec["doorWidth"]/2 <= spec["cab"]/2-spec["nose"]]
            save(name,near,parts,dict(floor=spec["floor"],width=spec["width"],doorWidth=spec["doorWidth"],
                 doors=spec.get("doorways",doors),bus=spec.get("bus",False)))
        for name in ["sedan","hatchback","compact-hatchback","kei","van","taxi","tall-taxi","cab-over",*saddles,
                     "sloep","sloep-wood","tour-boat","tour-boat-green","ferry","sailboat","cart","carriage","ox-wagon","ox-long"]:
            if only and name not in only:
                continue
            if name in ("cart","carriage","ox-wagon","ox-long"):
                piece = wagon(name,near)
            elif name in saddles:
                piece = two_wheeler(name,[component/unit for component in saddles[name]],near)
            elif name in sizes:
                piece = car(name,sizes[name],near)
            else:
                piece = boat(name,near)
            save(name,near,{"body":piece},{})


build()
