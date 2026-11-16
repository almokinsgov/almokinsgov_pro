import {haversine, derive, cleanTrack, cleanPoint, finite, routeOverlap, exportGPX, exportGeoJSON, pointsFromGeometry} from './geo.js';
import {getTracks, saveTrack, deleteTrack, getDraft, saveDraft, clearDraft} from './storage.js';
import {TrackMap} from './map.js';
import {paintChart, elevationSeries, timeSeries} from './charts.js';
import {analyzeTrack, telemetryCSV} from './analytics.js';
import {paintTelemetry, plotXMax, telemetryPointerValue, nearestSample} from './telemetry-chart.js';
const $=id=>document.getElementById(id);
const safe=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const uid=()=>globalThis.crypto?.randomUUID?.() || `rt-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const names={live:'LIVE RECORDER',builder:'TRACK BUILDER',library:'TRACK LIBRARY',compare:'COMPARE RUNS',settings:'SETTINGS'};
const defaults={accuracy:35,minDist:4,units:'metric'};
let settings={...defaults};
try {settings={...defaults,...JSON.parse(localStorage.getItem('roadtrace-prefs')||'{}')};} catch {}
let tracks=[],selectedId=null,view='live',installPrompt=null,toastTimer=null;
let builder={points:[],name:'New custom route',mode:'drive',type:'route',altSource:null};
let live={track:null,active:false,paused:false,watchId:null,lastPersist:0,breakNext:false,lastFix:null,wake:null};
let maps={},followLive=true;
// Track analytics remain local and are cached until points or elevation change.
let analyticsCache=new WeakMap();
let telemetryCursors={live:null,library:null,compare:null};
function motion(t){
  if(!t)return analyzeTrack({points:[]});
  const p=t.points||[],last=p.at(-1),signature=`${p.length}|${last?.ts}|${last?.alt}|${t.altSource||''}`;
  const old=analyticsCache.get(t);
  if(old?.signature===signature)return old.value;
  const value=analyzeTrack(t);analyticsCache.set(t,{signature,value});return value;
}
function accelFmt(n){return !finite(n)?'N/A':`${n.toFixed(2)} m/s²`;}
function smallStat(label,value,description=''){
  return `<div class="telemetry-stat"><span>${safe(label)}</span><strong>${safe(value)}</strong>${description?`<small>${safe(description)}</small>`:''}</div>`;
}
function performanceStats(analysis){
  const s=analysis.summary;
  return [
    smallStat('Maximum Speed',speedFmt(s.maxSpeedMps)),
    smallStat('90th Percentile Speed',speedFmt(s.p90SpeedMps)),
    smallStat('Peak Acceleration',accelFmt(s.peakAccelerationMps2)),
    smallStat('Peak Braking',accelFmt(s.peakDecelerationMps2),'Deceleration magnitude'),
    smallStat('Mean Acceleration',accelFmt(s.meanAccelerationMps2)),
    smallStat('Mean Braking',accelFmt(s.meanDecelerationMps2)),
    smallStat('Observed Moving Time',dur(s.observationSeconds?s.movingSeconds*1000:null)),
    smallStat('Observed Stopped Time',dur(s.observationSeconds?s.stoppedSeconds*1000:null),`${s.stops} stops of ≥5 seconds`)
  ].join('');
}
function qualityText(analysis){
  const s=analysis.summary;
  if(s.isManual)return 'Manual routes have no recorded timestamps. Speed and acceleration are unavailable until you import a timed journey.';
  if(s.isDemo)return 'DEMONSTRATION ONLY: these values come from synthetic points and are not actual driving measurements.';
  return `Quality: ${s.quality} · ${s.coveragePercent}% usable timed intervals · ${s.accelerationPairs} acceleration intervals · ${s.gaps} GPS gaps · ${s.sparseIntervals} sparse GPS intervals (${Math.round(s.sparseSeconds)} s, ${s.sparseTimePercent}% of elapsed time) · ${s.smoothedSpeedFixes} smoothed speed spikes · ${s.noisyFixes} rejected outliers · Speed: ${s.speedSource}`+
    (finite(s.meanAccuracyM)?` · Mean horizontal accuracy ${Math.round(s.meanAccuracyM)} m`:' · Horizontal accuracy unavailable')+
    '. GPS-derived acceleration is an estimate and short, sharp events may be smoothed or missed.';
}
function getTelemetryEntries(tab){
  if(tab==='live')return live.track?[{analysis:motion(live.track),color:'#10ad94',name:live.track.driver||'Live'}]:[];
  if(tab==='library'){const t=findSelected();return t?[{analysis:motion(t),color:'#10ad94',name:t.driver||t.name}]:[];}
  const [a,b]=tracksForCompare();return [a,b].filter(Boolean).map((t,i)=>({analysis:motion(t),color:i?'#ed994e':'#10ad94',name:t.driver||t.name}));
}
function inspectMessage(sample,name){
  if(!sample)return `${name}: no track data`;
  return `${name}: ${dur(sample.seconds*1000)} · ${lengthFmt(sample.distanceM)} · ${speedFmt(sample.speedMps)} · acceleration ${accelFmt(sample.accelerationMps2)} · elevation ${heightFmt(sample.alt)} · accuracy ${finite(sample.accuracy)?`${Math.round(sample.accuracy)} m`:'N/A'}`;
}
function drawTelemetry(tab){
  const entries=getTelemetryEntries(tab),axis=$(tab+'-analytics-axis')?.value||'time',xMax=plotXMax(entries.map(x=>x.analysis),axis,settings.units),cursor=telemetryCursors[tab];
  for(const metric of ['speed','accel'])paintTelemetry($(tab+'-'+metric+'-chart'),entries,{metric,axis,units:settings.units,cursor,xMax});
  const info=$(tab+'-telemetry-inspect');if(!info)return;
  info.textContent=finite(cursor)?entries.map(e=>inspectMessage(nearestSample(e.analysis,axis,cursor,settings.units),e.name)).join('  |  '):'Move across a chart to inspect speed, acceleration, elevation and location diagnostics at a specific point.';
}
function renderMotionFor(tab){
  const entries=getTelemetryEntries(tab);
  if(tab!=='compare'){
    const analysis=entries[0]?.analysis||analyzeTrack({points:[]});
    $(tab+'-analytics-stats').innerHTML=performanceStats(analysis);
    $(tab+'-analytics-quality').textContent=qualityText(analysis);
  }
  drawTelemetry(tab);
}

function notify(msg){const el=$('toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3900);}
function lengthFmt(m, digits=2){return settings.units==='imperial'?`${(m/1609.344).toFixed(digits)} mi`:`${(m/1000).toFixed(digits)} km`;}
function heightFmt(m){return !finite(m)?'N/A':settings.units==='imperial'?`${Math.round(m*3.28084)} ft`:`${Math.round(m)} m`;}
function speedFmt(mps){return !finite(mps)?'N/A':settings.units==='imperial'?`${(mps*2.236936).toFixed(1)} mph`:`${(mps*3.6).toFixed(1)} km/h`;}
function dur(ms){if(!finite(ms))return 'N/A';const n=Math.max(0,Math.round(ms/1000)),h=Math.floor(n/3600),m=Math.floor(n%3600/60),s=n%60;return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;}
function shortDur(ms){if(!finite(ms))return 'N/A';return ms>=3600000?dur(ms):dur(ms).slice(3);}
function niceDate(ts){return finite(ts)?new Date(ts).toLocaleString('en-NZ',{dateStyle:'medium',timeStyle:'short'}):'Undated';}
function displayName(t){return t?.name||'Untitled track';}
function trackStats(t){return derive(t||{points:[]});}
function activeElapsed(){const t=live.track;if(!t)return 0;const end=t.endedAt||(live.paused?t.pausedAt:Date.now());return Math.max(0,end-t.startedAt-(t.pausedMs||0));}
function currentTrack(){if(!live.track)return null;return {...live.track,activeMs:activeElapsed()};}
function setTab(next){if(!names[next])return;view=next;document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.id==='view-'+next));document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x.dataset.tab===next));$('current-view').textContent=names[next];
  requestAnimationFrame(()=>{const m=maps[next];m?.resize();if(next==='library')renderSelected();if(next==='compare')renderComparison();if(next==='builder')renderBuilder();if(next==='live')renderLive();});window.scrollTo({top:0,behavior:'instant'});
}
function download(filename,body,type){const blob=new Blob([body],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);}
function filename(name){return (name||'track').toLowerCase().replace(/[^a-z0-9_-]+/gi,'-').replace(/^-+|-+$/g,'').slice(0,65)||'track';}
function setBusy(button, busy, label){button.disabled=busy;if(busy){button.dataset.old=button.textContent;button.textContent=label||'Working...';}else{button.disabled=false;button.textContent=button.dataset.old||button.textContent;}}
function updateStatus(){let txt='READY TO RECORD',klass='status status-idle';if(live.active){txt=live.paused?'PAUSED':'● RECORDING';klass=live.paused?'status status-paused':'status status-recording';}else if(live.track){txt='RECOVERED SESSION';klass='status status-paused';}
  $('record-state').className=klass;$('record-state').textContent=txt;
  $('start-btn').disabled=live.active;$('start-btn').textContent=live.track&&!live.active?'Resume Recovered Session':'● Start Recording';
  $('pause-btn').disabled=!live.active;$('pause-btn').textContent=live.paused?'Resume':'Pause';$('stop-btn').disabled=!live.track;$('lap-btn').disabled=!live.active||live.paused;
  $('live-mode').disabled=!!live.track;$('live-driver').disabled=!!live.track;
}
function initMaps(){for(const tab of ['live','builder','library','compare'])maps[tab]=new TrackMap($('map-'+tab),{zoom:12});
  maps.live.onPan=()=>{followLive=false;};
  maps.builder.onAdd=pos=>{builder.points.push({...pos,alt:null,ts:null});invalidateBuilderElevation();renderBuilder();};
  maps.builder.onMove=(i,pos)=>{const old=builder.points[i];if(!old)return;builder.points[i]={...old,...pos,alt:null};invalidateBuilderElevation();renderBuilder();};
  document.querySelectorAll('[data-map]').forEach(el=>el.addEventListener('click',()=>{const tab=el.dataset.map,m=maps[tab];if(!m)return;
    if(el.dataset.zoom==='in')m.setZoom(m.zoom+1);
    if(el.dataset.zoom==='out')m.setZoom(m.zoom-1);
    if(el.dataset.zoom==='fit'){const pts=tab==='live'?(live.track?.points||[]):tab==='builder'?builder.points:tab==='library'?(findSelected()?.points||[]):tracksForCompare().flatMap(t=>t?.points||[]);if(pts.length)m.fit(pts);else if(tab==='live')locateMe();}
  }));
}
function renderLive(){const track=currentTrack(),st=trackStats(track);
  $('live-distance').innerHTML=`${safe(lengthFmt(st.distance).split(' ')[0])} <small>${settings.units==='metric'?'km':'mi'}</small>`;
  $('live-time').textContent=dur(track?.activeMs||0);
  $('live-speed').innerHTML=`${finite(st.averageSpeed)?(st.averageSpeed*(settings.units==='metric'?3.6:2.236936)).toFixed(1):'0.0'} <small>${settings.units==='metric'?'km/h':'mph'}</small>`;
  $('live-ascent').innerHTML=`${st.altCount>1?safe(heightFmt(st.ascent).split(' ')[0]):'N/A'} <small>${settings.units==='metric'?'m':'ft'}</small>`;
  $('gps-points').textContent=st.pointCount.toLocaleString('en-NZ');$('live-moving').textContent=dur(st.movingMs);
  $('live-alt-source').textContent=track?.altSource==='terrain'?'Open-Meteo terrain':track?.altSource==='synthetic'?'Demo only':'GPS if available';
  $('gps-accuracy').textContent=finite(live.lastFix?.accuracy)?`${Math.round(live.lastFix.accuracy)} m`:'Waiting for fix';
  $('gps-current-speed').textContent=speedFmt(live.lastFix?.speed);
  const acceleration=motion(live.track).samples.at(-1)?.accelerationMps2;
  $('live-current-accel').textContent=!finite(acceleration)?'N/A':acceleration < -0.05?`Braking ${accelFmt(-acceleration)}`:acceleration > 0.05?`Accelerating ${accelFmt(acceleration)}`:`Steady ${accelFmt(acceleration)}`;
  $('live-fix').textContent=live.lastFix?'GPS: '+Math.round(live.lastFix.accuracy)+' m':'GPS: Not connected';
  const laps=track?.laps||[];
  $('lap-list').innerHTML=laps.length?laps.map((lap,i)=>`<div class="lap-row"><span>Split ${i+1} · ${safe(lengthFmt(lap.distance))}</span><b>${dur(lap.elapsedMs)}</b></div>`).join(''):'<div class="empty-tiny">Splits appear here as you mark them.</div>';
  maps.live.setTracks(track?.points?.length?[{points:track.points,color:'#13b99e'}]:[]);
  maps.live.current=live.lastFix;
  if(followLive&&live.lastFix)maps.live.setView(live.lastFix,Math.max(maps.live.zoom,14));else maps.live.render();
  paintChart($('live-chart'),track?[elevationSeries(track)]:[],{empty:'GPS elevation data will appear here when available.'});
  renderMotionFor('live');
  updateStatus();
}
function invalidateBuilderElevation(){builder.altSource=null;for(const p of builder.points)p.alt=null;}
function renderBuilder(){builder.name=$('builder-name').value;builder.mode=$('builder-mode').value;builder.type='route';const st=trackStats(builder);
  $('builder-distance').innerHTML=`${safe(lengthFmt(st.distance).split(' ')[0])} <small>${settings.units==='metric'?'km':'mi'}</small>`;
  $('builder-points').textContent=builder.points.length;
  $('builder-elevation').textContent=st.altCount?'Terrain sampled':'Not retrieved';
  $('builder-waypoints').innerHTML=builder.points.length?builder.points.map((p,i)=>`<div class="waypoint-row"><span class="point-number">${i+1}</span><span>${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}</span><button data-delete-point="${i}" aria-label="Delete waypoint ${i+1}">×</button></div>`).join(''):'<div class="empty-tiny">Start clicking the map to build a track.</div>';
  $('builder-waypoints').querySelectorAll('[data-delete-point]').forEach(el=>el.addEventListener('click',()=>{builder.points.splice(Number(el.dataset.deletePoint),1);invalidateBuilderElevation();renderBuilder();}));
  maps.builder.setTracks([{points:builder.points,color:'#11a992',routeMarkers:true}],true);
  paintChart($('builder-chart'),[elevationSeries(builder)]);
}
async function persist(){try{tracks=await getTracks();tracks.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));renderLibrary();renderCompareSelectors();}catch(err){notify('Storage error: '+err.message);}}
async function saveNew(track){const copy=cleanTrack({...track,id:uid(),createdAt:Date.now(),schemaVersion:1});if(copy.points.length<1)throw Error('Track needs at least one point');await saveTrack(copy);await persist();return copy;}
function renderLibrary(){const filter=$('library-search').value.toLowerCase().trim();const list=tracks.filter(t=>[t.name,t.driver,t.mode].join(' ').toLowerCase().includes(filter));$('track-count').textContent=`${tracks.length} item${tracks.length===1?'':'s'} stored locally`;
  $('library-list').innerHTML=list.length?list.map(t=>{const st=trackStats(t);return `<button class="track-row ${t.id===selectedId?'selected':''}" data-track-id="${safe(t.id)}"><strong>${safe(displayName(t))}</strong><div class="track-meta">${safe(t.driver||'Unknown driver')} · ${safe(t.mode||'drive')} · ${safe(niceDate(t.createdAt))}</div><div class="track-distance">${safe(lengthFmt(st.distance))} · ${safe(shortDur(st.elapsedMs))}</div></button>`;}).join(''):'<div class="empty-tiny" style="padding:22px">No matching tracks yet.</div>';
  $('library-list').querySelectorAll('[data-track-id]').forEach(el=>el.addEventListener('click',()=>{selectedId=el.dataset.trackId;renderLibrary();renderSelected();}));
  if(selectedId&&!tracks.some(t=>t.id===selectedId))selectedId=null;
  if(!selectedId&&tracks.length)selectedId=tracks[0].id;
  if(view==='library')renderSelected();
}
function findSelected(){return tracks.find(t=>t.id===selectedId);}
function renderSelected(){const t=findSelected();$('library-empty').hidden=!!t;$('library-selected').hidden=!t;if(!t)return;
  const st=trackStats(t);
  $('selected-title').textContent=displayName(t);$('selected-subtitle').textContent=`${t.driver||'Unknown driver'} · ${niceDate(t.createdAt)} · ${t.points.length} points`;
  $('selected-type').textContent=t.type==='route'?'MANUAL ROUTE':t.demo?'DEMO / SYNTHETIC':'GPS / IMPORT';
  $('selected-distance').textContent=lengthFmt(st.distance);$('selected-time').textContent=shortDur(st.elapsedMs);
  $('selected-speed').textContent=speedFmt(st.averageSpeed);$('selected-ascent').textContent=st.altCount>1?heightFmt(st.ascent):'N/A';
  $('selected-elevation-note').textContent=t.altSource==='terrain'?'Open-Meteo terrain sample (90 m DEM)':t.altSource==='synthetic'?'Synthetic example elevation':'Recorded GPS elevation where available';
  maps.library.setTracks([{points:t.points,color:'#14b89d'}]);maps.library.resize();if(t.points.length)maps.library.fit(t.points);
  paintChart($('library-chart'),[elevationSeries(t)]);
  renderMotionFor('library');
}
function renderCompareSelectors(){const opts=tracks.map(t=>`<option value="${safe(t.id)}">${safe(t.name)} (${safe(t.driver||'Driver')})</option>`).join('');
  const a=$('compare-a'),b=$('compare-b'),oldA=a.value,oldB=b.value;a.innerHTML=opts;b.innerHTML=opts;
  a.value=tracks.some(t=>t.id===oldA)?oldA:(tracks[0]?.id||'');
  b.value=tracks.some(t=>t.id===oldB)?oldB:(tracks[1]?.id||tracks[0]?.id||'');
  if(view==='compare')renderComparison();
}
function tracksForCompare(){return [tracks.find(t=>t.id===$('compare-a').value),tracks.find(t=>t.id===$('compare-b').value)].filter(Boolean);}
function compareRow(t){const s=trackStats(t),m=motion(t).summary;return `<div class="detail-row"><span>Distance</span><b>${safe(lengthFmt(s.distance))}</b></div><div class="detail-row"><span>Elapsed</span><b>${safe(shortDur(s.elapsedMs))}</b></div><div class="detail-row"><span>Average speed</span><b>${safe(speedFmt(s.averageSpeed))}</b></div><div class="detail-row"><span>Elevation gain</span><b>${s.altCount>1?safe(heightFmt(s.ascent)):'N/A'}</b></div><div class="detail-row"><span>Max speed</span><b>${safe(speedFmt(m.maxSpeedMps))}</b></div><div class="detail-row"><span>Peak acceleration</span><b>${safe(accelFmt(m.peakAccelerationMps2))}</b></div><div class="detail-row"><span>Peak braking</span><b>${safe(accelFmt(m.peakDecelerationMps2))}</b></div><div class="detail-row"><span>Observed stopped time</span><b>${safe(m.observationSeconds?dur(m.stoppedSeconds*1000):'N/A')}</b></div>`;}
function renderComparison(){const [a,b]=tracksForCompare();$('compare-placeholder').hidden=!!(a&&b&&a.id!==b.id);$('compare-content').hidden=!(a&&b&&a.id!==b.id);if(!a||!b||a.id===b.id)return;
  $('compare-name-a').textContent=`${a.name} · ${a.driver||'Driver A'}`;$('compare-name-b').textContent=`${b.name} · ${b.driver||'Driver B'}`;
  $('compare-stats-a').innerHTML=compareRow(a);$('compare-stats-b').innerHTML=compareRow(b);
  const aa=trackStats(a),bb=trackStats(b),similarity=routeOverlap(a,b),valid=finite(aa.elapsedMs)&&finite(bb.elapsedMs)&&aa.elapsedMs>0&&bb.elapsedMs>0;
  $('compare-similarity').textContent=similarity==null?'N/A':`${similarity}%`;
  const diff=valid?Math.abs(aa.elapsedMs-bb.elapsedMs):null;
  $('compare-difference').textContent=valid?shortDur(diff):'N/A';
  $('compare-winner').textContent=valid?(aa.elapsedMs===bb.elapsedMs?'Same recorded duration':`${aa.elapsedMs<bb.elapsedMs?(a.driver||a.name):(b.driver||b.name)} recorded less elapsed time`):'Both runs need timestamps';
  $('compare-alert').textContent=similarity<50?'These tracks do not appear to follow the same route. Compare journey metrics cautiously.':similarity<80?'Partial route match detected. Differences may reflect different routes or GPS noise.':'Routes overlap well at the 120 m sampling tolerance, but may have different start and finish points.';
  maps.compare.setTracks([{points:a.points,color:'#13b99e'},{points:b.points,color:'#ee9a4c'}]);maps.compare.resize();maps.compare.fit([...a.points,...b.points]);
  paintChart($('compare-chart'),[timeSeries(a,'#10ad94'),timeSeries(b,'#e9934a')],{ySuffix:' min',empty:'Elapsed-time chart requires timestamped GPS recordings.'});
  renderMotionFor('compare');
}
async function fetchElevation(track){if(!navigator.onLine)throw Error('Internet required for terrain elevations');if(!track.points?.length)throw Error('Add points first');
  const points=track.points, count=Math.min(100,points.length);
  const idx=[...new Set(Array.from({length:count},(_,i)=>Math.round(i*(points.length-1)/Math.max(1,count-1))))];
  const sample=idx.map(i=>points[i]);
  const query=new URLSearchParams({latitude:sample.map(p=>p.lat.toFixed(5)).join(','),longitude:sample.map(p=>p.lon.toFixed(5)).join(',')});
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),20000);
  let data;
  try {const response=await fetch(`https://api.open-meteo.com/v1/elevation?${query}`,{signal:controller.signal});if(!response.ok)throw Error(`Elevation service returned ${response.status}`);data=await response.json();}
  finally{clearTimeout(timer);}
  if(!Array.isArray(data.elevation)||data.elevation.length!==sample.length)throw Error('Unexpected elevation service response');
  const alt=data.elevation.map(Number);
  if(!alt.every(Number.isFinite))throw Error('Invalid terrain elevation values');
  // Interpolate between sampled coordinates to keep large tracks manageable.
  let j=0;
  for(let i=0;i<points.length;i++) {
    while(j<idx.length-2&&i>idx[j+1])j++;
    const left=idx[j],right=idx[Math.min(j+1,idx.length-1)];
    const fraction=right===left?0:(i-left)/(right-left);
    points[i].alt=alt[j]+(alt[Math.min(j+1,alt.length-1)]-alt[j])*fraction;
  }
  track.altSource='terrain';
}
async function terrainBuilder(){const btn=$('builder-terrain');if(!builder.points.length)return notify('Add waypoints first');setBusy(btn,true,'Retrieving elevation...');try{await fetchElevation(builder);renderBuilder();notify('Terrain elevation added. Remember to save your route.');}catch(err){notify(err.message);}finally{setBusy(btn,false);}}
async function terrainSelected(){const t=findSelected();if(!t)return;const btn=$('selected-elevation');setBusy(btn,true,'Retrieving...');try{await fetchElevation(t);await saveTrack(t);await persist();notify('Terrain elevations saved to track.');}catch(err){notify(err.message);}finally{setBusy(btn,false);}}
function newTrack(){return {name:`${$('live-mode').selectedOptions[0].text} · ${new Date().toLocaleDateString('en-NZ')}`,
  driver:$('live-driver').value.trim()||'My device',mode:$('live-mode').value,type:'recording',points:[],laps:[],pausedMs:0,
  startedAt:Date.now(),createdAt:Date.now(),altSource:'gps',schemaVersion:1};}
async function requestWake(){try{if('wakeLock' in navigator){live.wake=await navigator.wakeLock.request('screen');}}catch{/* Wake lock may be blocked. */}}
async function releaseWake(){try{await live.wake?.release();}catch{}live.wake=null;}
function stopWatch(){if(live.watchId!==null){navigator.geolocation?.clearWatch(live.watchId);live.watchId=null;}}
function onFix(position){const c=position.coords,p=cleanPoint({lat:c.latitude,lon:c.longitude,alt:c.altitude,ts:position.timestamp,accuracy:c.accuracy,speed:c.speed});
  if(!p)return;
  live.lastFix=p;
  if(!live.active||live.paused){renderLive();return;}
  if(finite(p.accuracy)&&p.accuracy>Number(settings.accuracy)){$('live-banner').textContent=`GPS fix ignored: ${Math.round(p.accuracy)} m accuracy exceeds the ${settings.accuracy} m limit.`;renderLive();return;}
  const pts=live.track.points,prev=pts.at(-1);
  if(prev) {
    const dt=p.ts-prev.ts, d=haversine(prev,p);
    if(!finite(dt)||dt<=0)return;
    if(d<Number(settings.minDist) && dt<18000){renderLive();return;}
    if(!live.breakNext && dt>0 && d/(dt/1000)>100) {$('live-banner').textContent='GPS jump rejected due to implausible displacement.';return;}
  }
  if(live.breakNext){p.breakBefore=true;live.breakNext=false;}
  pts.push(p);
  $('live-banner').textContent='Recording locally. Keep the phone awake and the app visible for the best chance of uninterrupted GPS updates.';
  if(Date.now()-live.lastPersist>2500){live.lastPersist=Date.now();saveDraft({...live.track,pausedAt:live.paused?live.track.pausedAt:null}).catch(err=>notify('Autosave failed: '+err.message));}
  renderLive();
}
function onGpsError(e){$('live-banner').textContent=`GPS error: ${e.message||'Location unavailable'}. Check device permission and location settings.`;notify('GPS: '+(e.message||'Location unavailable'));}
function beginWatch(){if(!navigator.geolocation)throw Error('This browser does not support geolocation');if(!window.isSecureContext)throw Error('GPS requires HTTPS or http://localhost.');
  stopWatch();live.watchId=navigator.geolocation.watchPosition(onFix,onGpsError,{enableHighAccuracy:true,maximumAge:1000,timeout:20000});
}
async function startRecording(){if(live.active)return;
  if(!navigator.geolocation||!window.isSecureContext)return notify('GPS requires a supported browser on HTTPS or localhost.');
  if(!live.track){live.track=newTrack();} else {delete live.track.endedAt;delete live.track.activeMs;}
  if(finite(live.track.pausedAt)){ 
    live.track.pausedMs+=(Date.now()-live.track.pausedAt);delete live.track.pausedAt;live.breakNext=true;
  }
  live.active=true;live.paused=false;followLive=true;
  try{beginWatch();await requestWake();await saveDraft(live.track);renderLive();notify('Recording started. GPS permission may be requested.');}
  catch(err){live.active=false;live.paused=true;notify(err.message);renderLive();}
}
async function pauseRecording(){if(!live.active)return;
  if(!live.paused){live.paused=true;live.track.pausedAt=Date.now();stopWatch();releaseWake();notify('Recording paused.');}
  else {live.track.pausedMs+=Date.now()-live.track.pausedAt;delete live.track.pausedAt;live.paused=false;live.breakNext=true;try{beginWatch();requestWake();}catch(err){live.paused=true;live.track.pausedAt=Date.now();notify(err.message);}}
  await saveDraft(live.track).catch(err=>notify(err.message));renderLive();
}
async function finishRecording(){if(!live.track)return;stopWatch();releaseWake();const t=live.track;
  t.endedAt=live.paused?(t.pausedAt||Date.now()):Date.now();
  if(live.paused){t.pausedMs+=t.endedAt-(t.pausedAt||t.endedAt);delete t.pausedAt;}
  t.activeMs=t.endedAt-t.startedAt-t.pausedMs;
  live.active=false;live.paused=false;
  if(t.points.length<2){if(!confirm('Fewer than two GPS points were captured. Discard this session?')){live.track=t;live.paused=true;t.pausedAt=Date.now();renderLive();return;}await clearDraft();live.track=null;live.lastFix=null;renderLive();notify('Empty session discarded.');return;}
  try{const saved=await saveNew(t);await clearDraft();live.track=null;live.lastFix=null;selectedId=saved.id;renderLive();notify(`Saved ${saved.points.length} GPS points to your library.`);}
  catch(err){notify('Unable to save session: '+err.message);live.track=t;}
}
function markSplit(){if(!live.active||live.paused||!live.track.points.length)return notify('Wait for a GPS fix first');const st=trackStats(currentTrack());live.track.laps.push({ts:Date.now(),distance:st.distance,elapsedMs:activeElapsed()});saveDraft(live.track).catch(()=>{});renderLive();notify('Split marker added.');}
function locateMe(){if(!navigator.geolocation||!window.isSecureContext)return notify('Location needs HTTPS or localhost');navigator.geolocation.getCurrentPosition(p=>{const fix=cleanPoint({lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy,speed:p.coords.speed,alt:p.coords.altitude,ts:p.timestamp});live.lastFix=fix;followLive=true;maps.live.setView(fix,15);renderLive();},onGpsError,{enableHighAccuracy:true,timeout:20000,maximumAge:1000});}
function parseGPX(xml){const doc=new DOMParser().parseFromString(xml,'application/xml');if(doc.querySelector('parsererror'))throw Error('Invalid GPX XML');
  const all=(el,local)=>[...el.getElementsByTagName('*')].filter(node=>node.localName===local);
  const children=(el,local)=>[...el.children].filter(node=>node.localName===local);
  const runs=[...all(doc,'trk'),...all(doc,'rte')];
  if(!runs.length)throw Error('GPX contains no tracks or routes');
  return runs.map((r,i)=>{const nodeType=r.localName==='trk'?'trkpt':'rtept';const name=children(r,'name')[0]?.textContent||`Imported GPX ${i+1}`;
    const sections=r.localName==='trk'?all(r,'trkseg'):[r];const points=[];
    for(const section of sections){let first=true;for(const node of all(section,nodeType)){const p=cleanPoint({lat:node.getAttribute('lat'),lon:node.getAttribute('lon'),alt:children(node,'ele')[0]?.textContent??null,ts:children(node,'time')[0]?.textContent??null});if(p){if(first&&points.length)p.breakBefore=true;points.push(p);first=false;}}}
    return {name,points,mode:'drive',type:'recording'};
  }).filter(x=>x.points.length);
}
function parseJson(text){const obj=JSON.parse(text);
  if(obj?.type==='FeatureCollection'||obj?.type==='Feature'||obj?.type==='LineString'||obj?.type==='MultiLineString')return pointsFromGeometry(obj);
  const arr=Array.isArray(obj)?obj: Array.isArray(obj?.tracks)?obj.tracks: Array.isArray(obj?.points)?[obj]:null;
  if(!arr)throw Error('Unsupported JSON track format');
  return arr.map(cleanTrack).filter(t=>t.points.length);
}
async function importFiles(files){let imported=0;for(const file of files){try{
    if(file.size>35*1024*1024)throw Error('Files larger than 35 MB are not supported in this version');
    const text=await file.text();const raw=file.name.toLowerCase().endsWith('.gpx')?parseGPX(text):parseJson(text);
    if(!raw.length)throw Error('No usable GPS points found');
    for(const item of raw){const t=cleanTrack(item);const record={...t,id:uid(),name:t.name||file.name,driver:t.driver||$('import-driver').value.trim()||'Imported driver',mode:t.mode||'drive',type:t.type||'recording',createdAt:t.createdAt||Date.now(),schemaVersion:1,imported:true};await saveTrack(record);imported++;}
  }catch(err){notify(`Import ${file.name}: ${err.message}`);}}
  await persist();if(imported)notify(`Imported ${imported} track${imported===1?'':'s'} successfully.`);
}
function makeExamples(){
  const base=[[-35.115,173.261],[-35.116,173.264],[-35.118,173.268],[-35.122,173.272],[-35.127,173.277],[-35.132,173.282],[-35.136,173.287],[-35.139,173.293],[-35.140,173.298],[-35.139,173.304],[-35.135,173.309],[-35.130,173.314],[-35.126,173.318]];
  return [0,1].map(variant=>{
    const start=Date.now()-(variant+1)*86400000,secondsPerLeg=variant?52:47;
    const points=[];
    base.slice(1).forEach(([lat1,lon1],leg)=>{
      const [lat0,lon0]=base[leg],pieces=12;
      for(let step=leg===0?0:1;step<=pieces;step++){
        const i=leg*pieces+step,f=step/pieces;
        const lat=lat0+(lat1-lat0)*f+(variant?Math.sin(i*.19)*.000004:0);
        const lon=lon0+(lon1-lon0)*f+(variant?Math.cos(i*.13)*.000004:0);
        points.push({lat,lon,alt:22+leg*3+6*Math.sin(i/20),ts:start+(leg+f)*secondsPerLeg*1000,accuracy:8,speed:null});
      }
    });
    return {name:variant?'DEMO · Driver B':'DEMO · Driver A',driver:variant?'Demo Driver B':'Demo Driver A',mode:'drive',type:'recording',demo:true,altSource:'synthetic',startedAt:start,endedAt:points.at(-1).ts,points};
  });
}
function wire(){document.querySelectorAll('[data-tab]').forEach(el=>el.addEventListener('click',()=>setTab(el.dataset.tab)));
  $('start-btn').addEventListener('click',startRecording);$('pause-btn').addEventListener('click',pauseRecording);$('stop-btn').addEventListener('click',finishRecording);$('lap-btn').addEventListener('click',markSplit);$('locate-btn').addEventListener('click',locateMe);
  $('builder-name').addEventListener('input',renderBuilder);$('builder-mode').addEventListener('change',renderBuilder);
  $('builder-undo').addEventListener('click',()=>{builder.points.pop();invalidateBuilderElevation();renderBuilder();});
  $('builder-clear').addEventListener('click',()=>{if(builder.points.length&&!confirm('Clear all planned waypoints?'))return;builder.points=[];invalidateBuilderElevation();renderBuilder();});
  $('builder-save').addEventListener('click',async()=>{if(builder.points.length<2)return notify('Create at least two waypoints');try{const created=await saveNew({...builder,name:$('builder-name').value.trim()||'Custom route',mode:$('builder-mode').value,driver:'Manual planner',type:'route'});selectedId=created.id;notify('Route saved to library.');setTab('library');}catch(err){notify(err.message);}});
  $('builder-terrain').addEventListener('click',terrainBuilder);
  $('library-search').addEventListener('input',renderLibrary);
  $('selected-elevation').addEventListener('click',terrainSelected);
  $('selected-gpx').addEventListener('click',()=>{const t=findSelected();if(t)download(filename(t.name)+'.gpx',exportGPX(t),'application/gpx+xml');});
  $('selected-geojson').addEventListener('click',()=>{const t=findSelected();if(t)download(filename(t.name)+'.geojson',JSON.stringify(exportGeoJSON(t),null,2),'application/geo+json');});
  $('selected-csv').addEventListener('click',()=>{const t=findSelected();if(t)download(filename(t.name)+'-statistics.csv',telemetryCSV(t,motion(t)),'text/csv;charset=utf-8');});
  $('selected-rename').addEventListener('click',async()=>{const t=findSelected();if(!t)return;const name=prompt('New track name:',t.name);if(!name?.trim())return;t.name=name.trim().slice(0,120);await saveTrack(t);await persist();renderSelected();});
  $('selected-delete').addEventListener('click',async()=>{const t=findSelected();if(!t||!confirm(`Delete "${t.name}" from this device?`))return;await deleteTrack(t.id);selectedId=null;await persist();notify('Track deleted.');});
  $('compare-a').addEventListener('change',renderComparison);$('compare-b').addEventListener('change',renderComparison);
  $('compare-swap').addEventListener('click',()=>{const a=$('compare-a').value;$('compare-a').value=$('compare-b').value;$('compare-b').value=a;renderComparison();});
  for(const tab of ['live','library','compare']){
    $(tab+'-analytics-axis').addEventListener('change',()=>{telemetryCursors[tab]=null;drawTelemetry(tab);});
    for(const metric of ['speed','accel']){
      const canvas=$(tab+'-'+metric+'-chart');
      const inspect=e=>{const entries=getTelemetryEntries(tab),axis=$(tab+'-analytics-axis').value;
        telemetryCursors[tab]=telemetryPointerValue(canvas,e.clientX,plotXMax(entries.map(x=>x.analysis),axis,settings.units));drawTelemetry(tab);
      };
      canvas.addEventListener('pointermove',inspect);canvas.addEventListener('pointerdown',inspect);
      canvas.addEventListener('pointerleave',()=>{telemetryCursors[tab]=null;drawTelemetry(tab);});
    }
  }

  for(const [field,id] of [['accuracy','setting-accuracy'],['minDist','setting-min-dist'],['units','setting-units']]){$(id).value=String(settings[field]);$(id).addEventListener('change',()=>{settings[field]=$(id).value;localStorage.setItem('roadtrace-prefs',JSON.stringify(settings));renderLive();renderBuilder();renderLibrary();if(view==='compare')renderComparison();});}
  const bindImport=id=>$(id).addEventListener('change',async e=>{if(e.target.files.length)await importFiles([...e.target.files]);e.target.value='';});bindImport('import-file');bindImport('settings-import');
  $('backup-export').addEventListener('click',()=>download(`roadtrace-backup-${new Date().toISOString().slice(0,10)}.json`,JSON.stringify({app:'RoadTrace',version:'0.1.3',exportedAt:new Date().toISOString(),tracks},null,2),'application/json'));
  $('delete-all').addEventListener('click',async()=>{if(!tracks.length)return;if(!confirm(`Permanently delete all ${tracks.length} saved tracks? Export a backup first if needed.`))return;for(const t of tracks)await deleteTrack(t.id);selectedId=null;await persist();notify('All saved tracks deleted.');});
  $('demo-load').addEventListener('click',async()=>{for(const t of makeExamples())await saveNew(t);notify('Two synthetic example tracks added.');});
  window.addEventListener('online',()=>setOnline());window.addEventListener('offline',()=>setOnline());
  document.addEventListener('visibilitychange',async()=>{if(document.visibilityState==='hidden'&&live.track)saveDraft(live.track).catch(()=>{});if(document.visibilityState==='visible'&&live.active&&!live.paused)requestWake();});
  window.addEventListener('pagehide',()=>{if(live.track)saveDraft(live.track).catch(()=>{});});
  window.addEventListener('resize',()=>{if(view==='compare')renderComparison();else if(view==='library')renderSelected();else if(view==='live')renderLive();else if(view==='builder')renderBuilder();});
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install-btn').hidden=false;});
  $('install-btn').addEventListener('click',async()=>{if(!installPrompt)return;installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$('install-btn').hidden=true;});
}
function setOnline(){$('online-status').textContent=navigator.onLine?'● Online map':'○ Offline · tiles unavailable';$('online-status').style.color=navigator.onLine?'#438e75':'#aa7543';}
async function init(){wire();initMaps();setOnline();try{await persist();const recovered=await getDraft();if(recovered?.points){live.track=cleanTrack(recovered);live.track.id=uid();const checkpoint=recovered.pausedAt||recovered.checkpointAt||recovered.points.at(-1)?.ts||Date.now();live.track.pausedMs=(live.track.pausedMs||0)+Math.max(0,Date.now()-checkpoint);live.track.pausedAt=Date.now();live.active=false;live.paused=true;live.breakNext=true;
    $('live-banner').textContent=`Recovered an unfinished session with ${live.track.points.length} GPS points. Select Resume Recovered Session or Finish & Save.`;
    notify('An unfinished session was recovered from local storage.');
  }}catch(err){notify('Local database unavailable: '+err.message);}
  renderLive();renderBuilder();setInterval(()=>{if(live.active&&!live.paused){$('live-time').textContent=dur(activeElapsed());const st=trackStats(currentTrack());$('live-speed').innerHTML=`${finite(st.averageSpeed)?(st.averageSpeed*(settings.units==='metric'?3.6:2.236936)).toFixed(1):'0.0'} <small>${settings.units==='metric'?'km/h':'mph'}</small>`;}},1000);
  if('serviceWorker' in navigator && window.isSecureContext){navigator.serviceWorker.register('./sw.js').catch(err=>console.warn('PWA registration failed',err));}
}
init();
