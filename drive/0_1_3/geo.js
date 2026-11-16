// Pure geographic and track processing helpers. Coordinates use [lat, lon].
export const EARTH_RADIUS = 6371008.8;
export const metersToKm = n => n / 1000;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const finite = v => typeof v === 'number' && Number.isFinite(v);
export function haversine(a, b) {
  if (!a || !b) return 0;
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}
export function validPoint(p) {
  return p && finite(p.lat) && finite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
}
export function cleanPoint(p) {
  if (!p) return null;
  const lat = Number(p.lat ?? p.latitude);
  const lon = Number(p.lon ?? p.lng ?? p.longitude);
  if (!validPoint({lat, lon})) return null;
  const alt = p.alt == null && p.elevation == null ? null : Number(p.alt ?? p.elevation);
  const ts = p.ts == null && p.time == null ? null : new Date(p.ts ?? p.time).getTime();
  const accuracy = p.accuracy == null ? null : Number(p.accuracy);
  const speed = p.speed == null ? null : Number(p.speed);
  return {lat, lon, alt: finite(alt) ? alt : null, ts: finite(ts) ? ts : null,
    accuracy: finite(accuracy) && accuracy >= 0 ? accuracy : null,
    speed: finite(speed) && speed >= 0 ? speed : null, breakBefore: Boolean(p.breakBefore)};
}
export function cleanTrack(track) {
  const points = (Array.isArray(track?.points) ? track.points : []).map(cleanPoint).filter(Boolean).slice(0, 200000);
  return {...track, points, laps: Array.isArray(track?.laps) ? track.laps.filter(l => finite(l?.ts)) : []};
}
export function derive(track) {
  const points = track?.points || [];
  let distance = 0, ascent = 0, descent = 0, movingMs = 0, maxSpeed = 0;
  const samples = [];
  const threshold = track?.mode === 'walk' ? 0.4 : 1.0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!validPoint(p)) continue;
    const prev = i && !p.breakBefore ? points[i - 1] : null;
    const d = prev ? haversine(prev, p) : 0;
    distance += d;
    const dt = prev && finite(prev.ts) && finite(p.ts) ? (p.ts - prev.ts) : 0;
    const plausible = dt > 0 && dt < 120000;
    const calcSpeed = plausible ? d / (dt / 1000) : 0;
    if (plausible && calcSpeed >= threshold && calcSpeed < 100) movingMs += dt;
    if (plausible && calcSpeed < 100) maxSpeed = Math.max(maxSpeed, calcSpeed);
    if (prev && finite(p.alt) && finite(prev.alt)) {
      const delta = p.alt - prev.alt;
      if (Math.abs(delta) >= 3) delta > 0 ? ascent += delta : descent -= delta;
    }
    samples.push({distance, alt: finite(p.alt) ? p.alt : null, ts: finite(p.ts) ? p.ts : null, speed: calcSpeed < 100 ? calcSpeed : null});
  }
  const first = points.find(p => finite(p.ts))?.ts;
  const last = [...points].reverse().find(p => finite(p.ts))?.ts;
  const recordedMs = track?.type === 'route' ? null :
    finite(track?.startedAt) && finite(track?.endedAt)
      ? Math.max(0, track.endedAt - track.startedAt - (track.pausedMs || 0))
      : (finite(first) && finite(last) && last > first ? last - first : null);
  const activeMs = track?.type === 'route' ? null : finite(track?.activeMs) ? Math.max(0, track.activeMs) : recordedMs;
  return {distance, ascent, descent, movingMs, maxSpeed, elapsedMs: activeMs,
    averageSpeed: activeMs > 0 ? distance / (activeMs / 1000) : null,
    movingSpeed: movingMs > 0 ? distance / (movingMs / 1000) : null,
    samples, pointCount: points.length,
    altCount: points.filter(p => finite(p.alt)).length};
}
export function bbox(points) {
  const valid = points.filter(validPoint);
  if (!valid.length) return null;
  const bounds={minLat:Infinity,maxLat:-Infinity,minLon:Infinity,maxLon:-Infinity};
  for(const p of valid){bounds.minLat=Math.min(bounds.minLat,p.lat);bounds.maxLat=Math.max(bounds.maxLat,p.lat);bounds.minLon=Math.min(bounds.minLon,p.lon);bounds.maxLon=Math.max(bounds.maxLon,p.lon);}
  return bounds;
}
export function routeOverlap(a, b, toleranceM = 120) {
  const aPts = (a?.points || []).filter(validPoint);
  const bPts = (b?.points || []).filter(validPoint);
  if (!aPts.length || !bPts.length) return null;
  // Sampling limits comparison time even for very long GPS files.
  const sample = arr => arr.filter((_, i) => i % Math.max(1, Math.ceil(arr.length / 220)) === 0);
  const sampleA = sample(aPts), sampleB = sample(bPts);
  const cover = (x, y) => x.filter(p => y.some(q => haversine(p, q) <= toleranceM)).length / x.length;
  return Math.round(100 * Math.min(cover(sampleA, sampleB), cover(sampleB, sampleA)));
}
// GeoJSON permits foreign members in feature properties. Parallel arrays preserve
// the original sensor readings when the exported route is re-imported.
// Null values stay null rather than becoming fabricated zero-speed fixes.
export function exportGeoJSON(track) {
  const pts = track.points.filter(validPoint);
  const sections=[];let current=[];
  for(const p of pts){if(p.breakBefore&&current.length){sections.push(current);current=[];}current.push(p);}
  if(current.length)sections.push(current);
  const coordinate=p=>finite(p.alt)?[p.lon,p.lat,p.alt]:[p.lon,p.lat];
  const times=section=>section.map(p=>finite(p.ts)?new Date(p.ts).toISOString():null);
  const speeds=section=>section.map(p=>finite(p.speed)&&p.speed>=0?p.speed:null);
  const accuracies=section=>section.map(p=>finite(p.accuracy)&&p.accuracy>=0?p.accuracy:null);
  const multi=sections.length>1;
  const perSection=fn=>multi?sections.map(fn):fn(sections[0]||[]);
  const meta={
    name:track.name,driver:track.driver||'',mode:track.mode||'drive',trackType:track.type||'recording',
    startedAt:finite(track.startedAt)?track.startedAt:null,
    times:perSection(times),speedsMps:perSection(speeds),accuracyM:perSection(accuracies),
    altSource:track.altSource||null,description:'RoadTrace exported route'
  };
  for(const key of ['endedAt','activeMs','pausedMs'])if(finite(track[key]))meta[key]=track[key];
  return {type:'FeatureCollection',features:[{type:'Feature',properties:meta,
    geometry:multi?
      {type:'MultiLineString',coordinates:sections.map(section=>section.map(coordinate))}:
      {type:'LineString',coordinates:(sections[0]||[]).map(coordinate)}}]};
}

export function exportGPX(track) {
  const esc = x => String(x ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
  const sections=[];let current=[];for(const p of track.points.filter(validPoint)){if(p.breakBefore&&current.length){sections.push(current);current=[];}current.push(p);}if(current.length)sections.push(current);
  const segments=sections.map(section=>`    <trkseg>\n${section.map(p => `      <trkpt lat="${p.lat}" lon="${p.lon}">${finite(p.alt) ? `<ele>${p.alt}</ele>` : ''}${finite(p.ts) ? `<time>${new Date(p.ts).toISOString()}</time>` : ''}</trkpt>`).join('\n')}\n    </trkseg>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="RoadTrace 0.1.3" xmlns="http://www.topografix.com/GPX/1/1">\n  <trk>\n    <name>${esc(track.name)}</name>\n${segments}\n  </trk>\n</gpx>`;
}
export function pointsFromGeometry(geo) {
  const features = geo?.type === 'FeatureCollection' ? geo.features : geo?.type === 'Feature' ? [geo] : [{geometry: geo,properties:{}}];
  const result=[];
  for (const feature of features||[]) {
    const geom=feature?.geometry;
    if (!geom || !['LineString','MultiLineString'].includes(geom.type)) continue;
    const multi=geom.type==='MultiLineString';
    const lines=multi?geom.coordinates:[geom.coordinates];
    const properties=feature.properties||{};
    const sectionArray=(value,lineIndex)=>multi?value?.[lineIndex]:value;
    const points=[];
    lines.forEach((line,lineIndex)=>{
      const times=sectionArray(properties.times,lineIndex);
      const speeds=sectionArray(properties.speedsMps,lineIndex);
      const accuracies=sectionArray(properties.accuracyM,lineIndex);
      line.forEach((c,i)=>{
        const p=cleanPoint({lat:c[1],lon:c[0],alt:c.length>=3?c[2]:null,
          time:Array.isArray(times)?times[i]:null,
          speed:Array.isArray(speeds)?speeds[i]:null,
          accuracy:Array.isArray(accuracies)?accuracies[i]:null});
        if(p){if(i===0&&points.length)p.breakBefore=true;points.push(p);}
      });
    });
    if(points.length){
      const track={name:properties.name||'Imported GeoJSON',driver:properties.driver||'',
        mode:properties.mode||'drive',type:properties.trackType||'recording',points};
      if(['terrain','gps','synthetic'].includes(properties.altSource))track.altSource=properties.altSource;
      for(const key of ['startedAt','endedAt','activeMs','pausedMs']){
        if(finite(properties[key]))track[key]=properties[key];
      }
      result.push(track);
    }
  }
  return result;
}

// Distance to a line segment in screen space, useful for waypoint selection.
export function distanceToSegment(x, y, ax, ay, bx, by) {
  const dX = bx - ax, dY = by - ay;
  const t = clamp(((x - ax) * dX + (y - ay) * dY) / (dX * dX + dY * dY || 1), 0, 1);
  return Math.hypot(x - (ax + t * dX), y - (ay + t * dY));
}
