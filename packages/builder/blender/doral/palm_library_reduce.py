"""Fit a finished library palm to a face budget without tearing its fronds: trunk, stems and leaf cards shrink apart."""
import random

import bmesh
import bpy

from palm_library_tones import _is_leaf

SHARE = {"leaf": 0.62, "shaft": 0.06, "stem": 0.14, "trunk": 0.18}
CARD_RATIO = 0.25  # a 24-triangle leaflet card still bends with 6
DROPPED = ("fruit",)


def _group(name: str) -> str:
    nl = name.lower()
    if _is_leaf(nl) or "peel" in nl or "part" in nl:
        return "leaf"
    if "stitch" in nl:
        return "shaft"
    return "stem" if "branch" in nl or "breanch" in nl else "trunk"


def _cards(bm: bmesh.types.BMesh) -> list:
    seen, cards = set(), []
    for start in bm.verts:
        if start in seen:
            continue
        seen.add(start)
        stack, card = [start], [start]
        while stack:
            for edge in stack.pop().link_edges:
                for v in edge.verts:
                    if v not in seen:
                        seen.add(v)
                        stack.append(v)
                        card.append(v)
        cards.append(card)
    return cards


def _thin_cards(me: bpy.types.Mesh, keep: float) -> None:
    """Drop whole leaflet cards and widen the rest, so the crown keeps its cover."""
    bm = bmesh.new()
    bm.from_mesh(me)
    grow, rnd, gone = min(1.5, keep ** -0.4), random.Random(7), []
    for card in _cards(bm):
        if rnd.random() > keep:
            gone += card
            continue
        mid = sum((v.co for v in card), card[0].co * 0.0) / len(card)
        for v in card:
            v.co = mid + (v.co - mid) * grow
    bmesh.ops.delete(bm, geom=gone, context="VERTS")
    bm.to_mesh(me)
    bm.free()


def _only(obj: bpy.types.Object, group: str) -> bpy.types.Object:
    part = obj.copy()
    part.data = obj.data.copy()
    bpy.context.collection.objects.link(part)
    names = [m.name if m else "" for m in part.data.materials]
    bm = bmesh.new()
    bm.from_mesh(part.data)
    other = [f for f in bm.faces if _group(names[f.material_index]) != group
             or any(w in names[f.material_index].lower() for w in DROPPED)]
    bmesh.ops.delete(bm, geom=other, context="FACES")
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(part.data)
    bm.free()
    return part


def reduced_palm(obj: bpy.types.Object, cap: int) -> bpy.types.Object:
    """A copy of the palm with at most about `cap` triangles."""
    parts = [(g, _only(obj, g)) for g in SHARE]
    parts = [p for p in parts if p[1].data.polygons] + [p for p in parts if not p[1].data.polygons]
    left, need = cap, sum(SHARE.values())
    # The groups that already fit hand their spare faces to the others.
    for group, part in sorted(parts, key=lambda p: len(p[1].data.polygons) / SHARE[p[0]]):
        faces = len(part.data.polygons)
        room = left * SHARE[group] / need
        need -= SHARE[group]
        if faces > room:
            ratio = room / faces
            if group == "leaf" and ratio < CARD_RATIO:
                _thin_cards(part.data, ratio / CARD_RATIO)
                ratio = CARD_RATIO
            mod = part.modifiers.new("Fit", "DECIMATE")
            mod.ratio = ratio
            bpy.ops.object.select_all(action="DESELECT")
            part.select_set(True)
            bpy.context.view_layer.objects.active = part
            bpy.ops.object.modifier_apply(modifier=mod.name)
        left -= len(part.data.polygons)
    bpy.ops.object.select_all(action="DESELECT")
    for _, part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0][1]
    bpy.ops.object.join()
    return bpy.context.active_object
