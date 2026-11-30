// @ts-nocheck
// The software painter bakes the current district into its street backdrop.
// Keep just the previous footprint's clean pixels to undo a hover, including
// their original depth. Moving traffic then costs the same as on an unlit map.
export function districtBackdrop() {
  let saved;
  return {
    get current() { return saved?.mark || null; },
    reset() { saved=null; },
    update(mark,cam,ratio,width,height,surfaces,paint) {
      if ((saved?.mark || null) === mark) return [];
      const dirty=[];
      if (saved?.rect) {
        const { rect, tiles }=saved;
        surfaces.forEach(({base,live,channels},i) => {
          const row=(rect.right-rect.left)*channels;
          for (let y=rect.top; y<rect.bottom; y++) {
            const at=(y*width+rect.left)*channels, start=(y-rect.top)*row;
            const slice=tiles[i].subarray(start,start+row);
            base.set(slice,at); live.set(slice,at);
          }
        });
        dirty.push(rect);
      }
      saved=null;
      if (!mark) return dirty;
      const p=cam.project(mark.center);
      const reach=axis => axis.reduce((sum,v,k) => sum+Math.abs(v)*mark.half[k],0)*cam.scale;
      const rx=reach(cam.right), ry=reach(cam.down), t=mark.title;
      const rect={ left:Math.max(0,Math.floor(Math.min(p.x-rx,t ? t.x-t.width/2 : Infinity)*ratio)-1),
        right:Math.min(width,Math.ceil(Math.max(p.x+rx,t ? t.x+t.width/2 : -Infinity)*ratio)+1),
        top:Math.max(0,Math.floor(Math.min(p.y-ry,t ? t.y-t.height/2 : Infinity)*ratio)-1),
        bottom:Math.min(height,Math.ceil(Math.max(p.y+ry,t ? t.y+t.height/2 : -Infinity)*ratio)+1) };
      const tiles=[];
      saved={mark,rect:null,tiles};
      if (rect.left>=rect.right || rect.top>=rect.bottom) return dirty;
      saved.rect=rect;
      paint();
      for (const {base,live,channels} of surfaces) {
        const stride=(rect.right-rect.left)*channels;
        const tile=new base.constructor(stride*(rect.bottom-rect.top));
        for (let y=rect.top; y<rect.bottom; y++) {
          const at=(y*width+rect.left)*channels;
          tile.set(base.subarray(at,at+stride),(y-rect.top)*stride);
          base.set(live.subarray(at,at+stride),at);
        }
        tiles.push(tile);
      }
      dirty.push(rect);
      return dirty;
    },
  };
}
