import {clamp, bbox, haversine} from './geo.js';
// Dependency-free slippy-map renderer. External tiles are online-only.
const MAX_TILES = 210;
const tileCache = new Map();
const PI = Math.PI;
const size = 256;
function project(lat, lon, zoom) {
  const scale = size * 2 ** zoom;
  const s = Math.sin(clamp(lat, -85.05112878, 85.05112878) * PI / 180);
  return {x: (lon + 180) / 360 * scale, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * PI)) * scale};
}
function unproject(x, y, zoom) {
  const scale = size * 2 ** zoom;
  const n = PI - 2 * PI * y / scale;
  return {lat: 180 / PI * Math.atan(Math.sinh(n)), lon: x / scale * 360 - 180};
}
function getTile(z, x, y, callback) {
  const n = 2 ** z;
  if (y < 0 || y >= n) return null;
  const normalizedX = ((x % n) + n) % n;
  const key = `${z}/${normalizedX}/${y}`;
  let entry = tileCache.get(key);
  if (!entry) {
    const img = new Image();
    entry = {img, state: 'loading', listeners: new Set(), touched: Date.now()};
    tileCache.set(key, entry);
    img.onload = () => {entry.state = 'ok'; entry.listeners.forEach(cb => cb()); entry.listeners.clear();};
    img.onerror = () => {entry.state = 'failed'; entry.listeners.clear();};
    img.src = `https://tile.openstreetmap.org/${key}.png`;
    if (tileCache.size > MAX_TILES) {
      for (const [k, v] of tileCache) {
        if (tileCache.size <= MAX_TILES) break;
        if (v.state !== 'loading' && k !== key) tileCache.delete(k);
      }
    }
  }
  entry.touched = Date.now();
  if (entry.state === 'loading') entry.listeners.add(callback);
  return entry.state === 'ok' ? entry.img : null;
}
export class TrackMap {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.zoom = opts.zoom ?? 12;
    this.center = opts.center || {lat:-35.115, lon:173.263};
    this.tracks = [];
    this.markers = [];
    this.current = null;
    this.editable = false;
    this.onAdd = null;
    this.onMove = null;
    this.onPan = null;
    this.drag = null;
    this.pending = false;
    this.bind();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement);
    this.resize();
  }
  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width), h = Math.max(1, rect.height);
    this.w = w; this.h = h;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr,0,0,dpr,0,0);
    this.render();
  }
  screenPoint(p) {
    const a = project(p.lat, p.lon, this.zoom);
    const c = project(this.center.lat, this.center.lon, this.zoom);
    const n = size * 2 ** this.zoom;
    let dx = a.x - c.x;
    if (dx > n / 2) dx -= n;
    if (dx < -n / 2) dx += n;
    return {x: this.w / 2 + dx, y: this.h / 2 + a.y - c.y};
  }
  geoPoint(x,y) {
    const c = project(this.center.lat, this.center.lon, this.zoom);
    return unproject(c.x + x - this.w/2, c.y + y - this.h/2, this.zoom);
  }
  pan(dx, dy) {
    const c = project(this.center.lat, this.center.lon, this.zoom);
    this.center = unproject(c.x - dx, c.y - dy, this.zoom);
    this.center.lat = clamp(this.center.lat, -85, 85);
    this.render();
  }
  setZoom(z, anchor = null) {
    const old = anchor ? this.geoPoint(anchor.x, anchor.y) : null;
    this.zoom = clamp(z, 2, 19);
    if (old) {
      const p = this.screenPoint(old);
      this.pan(anchor.x - p.x, anchor.y - p.y);
    }
    this.render();
  }
  setView(pos, zoom = this.zoom) {this.center = {lat:pos.lat, lon:pos.lon}; this.zoom = zoom; this.render();}
  fit(points) {
    const b = bbox(points);
    if (!b) return;
    const minLatLon = project(b.minLat,b.minLon,0), maxLatLon = project(b.maxLat,b.maxLon,0);
    const width = Math.abs(maxLatLon.x - minLatLon.x), height = Math.abs(maxLatLon.y - minLatLon.y);
    const z = Math.floor(Math.log2(Math.min(Math.max(1,this.w-90)/(width||1), Math.max(1,this.h-90)/(height||1))));
    this.center = {lat: (b.minLat+b.maxLat)/2, lon:(b.minLon+b.maxLon)/2};
    this.zoom = clamp(Number.isFinite(z)?z:15, 3, 17);
    this.render();
  }
  setTracks(tracks, editable = false) {this.tracks = tracks; this.editable = editable; this.render();}
  render() {
    if (!this.w || !this.h) return;
    const {ctx, w, h, zoom} = this;
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle = '#d8e2e8'; ctx.fillRect(0,0,w,h);
    const c = project(this.center.lat,this.center.lon,zoom);
    const left = c.x - w/2, top=c.y-h/2;
    const x0 = Math.floor(left/size), y0=Math.floor(top/size);
    for (let y=y0; y*size < top+h; y++) for (let x=x0; x*size < left+w; x++) {
      const sx=x*size-left, sy=y*size-top;
      ctx.fillStyle=(x+y)%2?'#e1e8ed':'#dae4e8'; ctx.fillRect(sx,sy,size,size);
      const img=getTile(zoom,x,y,() => this.schedule());
      if (img) ctx.drawImage(img,sx,sy,size,size);
    }
    for (const [i, track] of this.tracks.entries()) {
      const pts = (track.points||[]).filter(p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon));
      if (!pts.length) continue;
      ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
      ctx.beginPath();pts.forEach((p,j)=>{const s=this.screenPoint(p); j&&!p.breakBefore?ctx.lineTo(s.x,s.y):ctx.moveTo(s.x,s.y);});
      ctx.strokeStyle='rgba(9,29,45,.64)';ctx.lineWidth=8; ctx.stroke();
      ctx.strokeStyle=track.color||'#16bca4';ctx.lineWidth=4.5;ctx.stroke();
      if (track.routeMarkers || (this.editable && i===this.tracks.length-1)) {
        pts.forEach((p,j)=>{const s=this.screenPoint(p);
          ctx.fillStyle='#fff';ctx.strokeStyle=track.color||'#13bba5';ctx.lineWidth=2.5;
          ctx.beginPath();ctx.arc(s.x,s.y, j===0||j===pts.length-1?7:5,0,PI*2);ctx.fill();ctx.stroke();
        });
      } else {
        for (const [index, color] of [[0,'#10a88e'],[pts.length-1,'#f59d48']]) {
          const s=this.screenPoint(pts[index]);ctx.fillStyle=color;ctx.strokeStyle='#fff';ctx.lineWidth=3;
          ctx.beginPath();ctx.arc(s.x,s.y,6,0,PI*2);ctx.fill();ctx.stroke();
        }
      }
      ctx.restore();
    }
    if (this.current) {
      const p=this.screenPoint(this.current);
      ctx.fillStyle='rgba(20,128,240,.18)';
      ctx.beginPath();ctx.arc(p.x,p.y,Math.min(120,Math.max(15, (this.current.accuracy||15)/(haversine(this.geoPoint(0,h/2), this.geoPoint(100,h/2))/100)*1.0)),0,PI*2);ctx.fill();
      ctx.fillStyle='#0b71e7';ctx.strokeStyle='#fff';ctx.lineWidth=3.5;
      ctx.beginPath();ctx.arc(p.x,p.y,8,0,PI*2);ctx.fill();ctx.stroke();
    }
    // Subtle coordinate grid stays visible when online map tiles are unavailable.
    ctx.fillStyle='rgba(12,42,63,.7)';ctx.font='11px system-ui';
    if (!this.tracks.length && !this.current) {ctx.fillText(`${this.center.lat.toFixed(4)}°, ${this.center.lon.toFixed(4)}°`,14,h-18);}
  }
  schedule() {
    if (this.pending) return;
    this.pending=true;requestAnimationFrame(()=>{this.pending=false;this.render();});
  }
  bind() {
    const el=this.canvas;
    el.addEventListener('pointerdown',e=>{
      if (e.button!==0) return;
      el.setPointerCapture(e.pointerId);
      const point={x:e.offsetX,y:e.offsetY};
      let waypoint=-1;
      if (this.editable && this.tracks.length) {
        const pts=this.tracks[this.tracks.length-1].points||[];
        for(let i=pts.length-1;i>=0;i--) {const s=this.screenPoint(pts[i]); if(Math.hypot(s.x-point.x,s.y-point.y)<15) {waypoint=i;break;}}
      }
      this.drag={start:point,last:point,moved:false,waypoint};
      el.style.cursor=waypoint>=0?'grabbing':'grabbing';
    });
    el.addEventListener('pointermove',e=>{
      if (!this.drag) return;
      const p={x:e.offsetX,y:e.offsetY};
      if (Math.hypot(p.x-this.drag.start.x,p.y-this.drag.start.y)>5) this.drag.moved=true;
      if (this.drag.moved) {
        if (this.drag.waypoint>=0 && this.onMove) this.onMove(this.drag.waypoint,this.geoPoint(p.x,p.y));
        else {this.pan(p.x-this.drag.last.x,p.y-this.drag.last.y);this.onPan?.();}
      }
      this.drag.last=p;
    });
    const finish=e=>{
      if (!this.drag) return;
      const drag=this.drag;this.drag=null;el.style.cursor='grab';
      if (!drag.moved && this.editable && drag.waypoint<0 && this.onAdd) this.onAdd(this.geoPoint(e.offsetX,e.offsetY));
    };
    el.addEventListener('pointerup',finish);
    el.addEventListener('pointercancel',()=>{this.drag=null;el.style.cursor='grab';});
    el.addEventListener('wheel',e=>{e.preventDefault();this.setZoom(this.zoom+(e.deltaY<0?1:-1),{x:e.offsetX,y:e.offsetY});},{passive:false});
    el.addEventListener('dblclick',e=>{e.preventDefault();this.setZoom(this.zoom+1,{x:e.offsetX,y:e.offsetY});});
  }
}
