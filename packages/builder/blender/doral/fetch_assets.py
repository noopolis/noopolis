"""Download CC0 photo-scanned PBR maps, HDRIs and plant meshes from Poly Haven and ambientCG."""
import argparse
import concurrent.futures
import json
import os
import urllib.request
import zipfile

UA = {"User-Agent": "noopolis-doral-nature/1.0"}

POLYHAVEN_HDRIS = [
    ("kloofendal_43d_clear_puresky", "2k"),
    ("kloofendal_38d_partly_cloudy_puresky", "2k"),
    ("qwantani_dusk_1_puresky", "2k"),
]

POLYHAVEN_TEXTURES = [
    ("bark_bluegum", "2k"),
    ("bark_platanus", "2k"),
    ("palm_bark", "2k"),
    ("palm_tree_bark", "2k"),
    ("aerial_wood_snips", "2k"),
    ("concrete_pavers_02", "2k"),
    ("interlocking_concrete_pavers", "2k"),
    ("cobblestone_floor_04", "2k"),
    ("large_floor_tiles_02", "2k"),
    ("large_sandstone_blocks_01", "2k"),
    ("concrete_floor_worn_001", "2k"),
    ("asphalt_04", "2k"),
    ("aerial_sand", "2k"),
    ("coral_stone_wall", "2k"),
]

POLYHAVEN_MODELS = [
    ("grass_bermuda_01", "1k"),
    ("shrub_02", "1k"),
    ("shrub_03", "1k"),
    ("fern_02", "1k"),
    ("flower_gazania", "1k"),
    ("periwinkle_plant", "1k"),
    ("anthurium_botany_01", "1k"),
]

AMBIENTCG_MATERIALS = [
    ("Grass004", "2K-JPG"),
    ("Grass001", "2K-JPG"),
]


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_file(url: str, dest: str) -> None:
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    tmp = dest + ".part"
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as resp, open(tmp, "wb") as fh:
        while True:
            chunk = resp.read(65536)
            if not chunk:
                break
            fh.write(chunk)
    os.replace(tmp, dest)


def download_polyhaven_hdri(asset: str, res: str, root: str) -> str:
    info = fetch_json(f"https://api.polyhaven.com/files/{asset}")
    entry = info["hdri"][res]["exr"]
    dest = os.path.join(root, "hdri", f"{asset}_{res}.exr")
    download_file(entry["url"], dest)
    return f"hdri:{asset}"


def download_polyhaven_texture(asset: str, res: str, root: str) -> str:
    info = fetch_json(f"https://api.polyhaven.com/files/{asset}")
    folder = os.path.join(root, "textures", asset)
    for map_name in ("Diffuse", "nor_gl", "Rough", "AO", "Displacement"):
        if map_name not in info or res not in info[map_name]:
            continue
        formats = info[map_name][res]
        ext = "jpg" if "jpg" in formats else ("png" if "png" in formats else next(iter(formats)))
        url = formats[ext]["url"]
        dest = os.path.join(folder, f"{asset}_{map_name}_{res}.{ext}")
        download_file(url, dest)
    return f"tex:{asset}"


def download_polyhaven_model(asset: str, res: str, root: str) -> str:
    info = fetch_json(f"https://api.polyhaven.com/files/{asset}")
    entry = info["gltf"][res]["gltf"]
    folder = os.path.join(root, "models", asset)
    main_dest = os.path.join(folder, f"{asset}_{res}.gltf")
    download_file(entry["url"], main_dest)
    for rel_path, inc in entry.get("include", {}).items():
        download_file(inc["url"], os.path.join(folder, rel_path))
    return f"model:{asset}"


def download_ambientcg(asset: str, variant: str, root: str) -> str:
    folder = os.path.join(root, "textures", asset)
    marker = os.path.join(folder, ".done")
    if os.path.exists(marker):
        return f"acg:{asset} (cached)"
    url = f"https://ambientcg.com/get?file={asset}_{variant}.zip"
    zip_path = os.path.join(folder, f"{asset}_{variant}.zip")
    download_file(url, zip_path)
    with zipfile.ZipFile(zip_path, "r") as zf:
        zf.extractall(folder)
    os.remove(zip_path)
    with open(marker, "w", encoding="utf-8") as fh:
        fh.write("ok\n")
    return f"acg:{asset}"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True, help="Cache directory for downloaded assets")
    parser.add_argument("--only", default="", help="Comma-separated filter: hdri,textures,models,acg")
    args = parser.parse_args()
    only = set(x.strip() for x in args.only.split(",") if x.strip())

    jobs = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        if not only or "hdri" in only:
            for a, r in POLYHAVEN_HDRIS:
                jobs.append(pool.submit(download_polyhaven_hdri, a, r, args.out))
        if not only or "textures" in only:
            for a, r in POLYHAVEN_TEXTURES:
                jobs.append(pool.submit(download_polyhaven_texture, a, r, args.out))
        if not only or "models" in only:
            for a, r in POLYHAVEN_MODELS:
                jobs.append(pool.submit(download_polyhaven_model, a, r, args.out))
        if not only or "acg" in only:
            for a, v in AMBIENTCG_MATERIALS:
                jobs.append(pool.submit(download_ambientcg, a, v, args.out))
        for fut in concurrent.futures.as_completed(jobs):
            print("OK", fut.result(), flush=True)


if __name__ == "__main__":
    main()
