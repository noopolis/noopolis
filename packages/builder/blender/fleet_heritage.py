import json

from fleet_mesh import Model, black, steel, white


def houseboat(file):
    hull = Model(True)
    hull.side("ink",0,.414,0,1,.972)
    hull.side("#9d4c37",0,.102,.008,1,.051)
    hull.box("#312e2c",(0,.777,.038),(1,.155,.076))
    hull.box("#b2895f",(0,.846,.076),(1,.031,.048))
    fender = Model(True)
    fender.tube("#c6ae7c",(0,.874,0),(0,.466,.15),.023)
    fender.tube("#24272b",(0,.187,.163),(0,.672,.163),.105,8)
    fender.tube(steel,(0,.603,.163),(0,.65,.163),.108,8)
    def packed(model):
        _, parts = model.export("edge")
        return [dict(paint=paint.split("|")[0],points=[[round(coord,4) for coord in point] for point in points],faces=faces)
                for paint,points,_,faces in parts]
    with file.open("w") as stream:
        json.dump(dict(panel=packed(hull),fender=packed(fender)),stream,separators=(",",":"))


def wagon(name, near):
    cart = Model(near)
    coach, ox = name=="carriage",name.startswith("ox-")
    length = 3.66 if coach else 5.51 if name=="ox-long" else 2.95 if ox else 1.94
    mid = -1.32 if ox else -1.06 if coach else -.976
    deck = .82 if ox else .734 if coach else .68
    colour = "#9c3827" if coach else "#ab7442"
    cart.box("#764725",(mid,deck-.09,0),(length,.18,1.28))
    for hand in (-1,1):
        for along in ([mid-length*.34,mid+length*.34] if ox or coach else [mid+.1]):
            size = .603 if ox else .54 if coach else .5
            cart.wheel(along,size,hand*.746,size,.13,not ox)
        cart.box(colour,(mid,deck+.242,hand*.594),(length,.484,.086))
        if near:
            cart.side("#997148",mid,deck+.23,hand*.64,length-.04,.42,4)
            for along in (-.43,-.11,.22,.46):
                cart.box(black,(mid+length*along,deck+.234,hand*.651),(.064,.489,.05))
        cart.box("#6a4225",(.45,deck+.066,hand*.419),(2.32,.089,.092))
    if coach:
        cart.box("#eeddc1",(mid-.23,1.71,0),(length-.54,.93,1.26),.34)
        for hand in (-1,1):
            cart.side("#534238",mid-.24,1.56,hand*.639,length-.82,.28,3)
    else:
        cart.box("#ce9857",(mid,deck+.36,0),(.38,.083,1.15))
    for hand in ([-1,1] if coach or ox else [0]):
        along = mid+length/2+1.23
        across = hand*.44
        hide = "#a58b6a" if ox else "#845238"
        cart.box(hide,(along,1.071,across),(1.6,.68,.544),.268)
        cart.tube(hide,(along+.441,1.163,across),(along+.698,1.827,across),.194)
        cart.box(hide,(along+.857,1.735,across),(.57,.32,.294),.122)
        for side in (-1,1):
            for end in (-1,1):
                cart.tube("#694d37",(along+end*.526,.019,across+side*.196),(along+end*.478,.975,across+side*.179),.09,5)
            if near:
                cart.box(black,(along+.89,1.759,across+side*.152),(.04,.04,.021))
                cart.tube(white if ox else hide,(along+.689,1.832,across+side*.08),
                          (along+.65,2.01,across+side*(.35 if ox else .111)),.047)
    return cart
