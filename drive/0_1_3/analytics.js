// RoadTrace v0.1.3: descriptive movement analytics, derived locally from saved points.
// All internal speeds are m/s, acceleration is m/s², distances are metres.
import {finite, validPoint, haversine} from './geo.js';

const MAX_SPEED = 100;             // diagnostic outlier rejection only, not a speed target
const MAX_ACCELERATION = 12;       // reject single-interval GPS noise beyond ±12 m/s²
const MAX_PAIR_SECONDS = 30;       // never measure acceleration across long GPS outages
const STOP_SECONDS = 5;
const SPARSE_SECONDS = 10; // Record quality warning, not necessarily a GPS outage.
const MAX_ACCEL_INTERVAL = 5; // Avoid acceleration derived from sparse movement averages.

function median3(a,b,c){return Math.max(Math.min(a,b),Math.min(Math.max(a,b),c));}
export const isTimedTrack = track => (track?.points||[]).some(p=>finite(p.ts));

export function analyzeTrack(track) {
  const points=Array.isArray(track?.points)?track.points:[];
  const samples=[];
  const threshold=track?.mode==='walk'?0.35:0.8;
  let distanceM=0, totalTime=0, lastTimestamp=null, segment=0, plotSection=0, gaps=0;
  let timedPairs=0, observedPairs=0, speedPairs=0, accelerationPairs=0;
  let sensorFixes=0, calculatedFixes=0, noisyFixes=0, smoothedSpeedFixes=0;
  let sparseIntervals=0, sparseSeconds=0, longestIntervalSeconds=0;
  let accuracySum=0, accuracyCount=0;
  for(let i=0;i<points.length;i++) {
    const p=points[i];
    if(!validPoint(p))continue;
    const prev=i>0?points[i-1]:null;
    const breakBefore=Boolean(p.breakBefore||!prev||!validPoint(prev));
    const dt=prev&&finite(prev.ts)&&finite(p.ts)?(p.ts-prev.ts)/1000:null;
    const gap=!breakBefore&&(dt===null||dt<=0||dt>MAX_PAIR_SECONDS);
    if(!breakBefore&&finite(dt)&&dt>0){
      longestIntervalSeconds=Math.max(longestIntervalSeconds,dt);
      if(dt>=SPARSE_SECONDS){sparseIntervals++;sparseSeconds+=dt;}
    }
    if(breakBefore||gap){segment++;if(gap&&prev)gaps++;}
    // Break visual chart lines at sparse intervals without discarding their
    // geometric distance or inferring an actual recording pause.
    if(breakBefore||gap||(finite(dt)&&dt>=SPARSE_SECONDS))plotSection++;
    const distanceStep=(!breakBefore&&prev)?haversine(prev,p):0;
    const physicallyPossible = dt===null || dt<=0 || distanceStep/dt<=MAX_SPEED;
    // A known GPS teleport should not pollute plotted distance or performance metrics.
    if(physicallyPossible)distanceM+=distanceStep;
    else noisyFixes++;
    if(finite(p.accuracy)){accuracySum+=p.accuracy;accuracyCount++;}
    if(finite(p.ts)){
      if(lastTimestamp!==null&&dt>0&&!breakBefore) totalTime+=dt;
      lastTimestamp=p.ts;
    }
    if(!breakBefore&&finite(dt)&&dt>0)timedPairs++;
    const goodPair=!!prev&&!breakBefore&&!gap&&physicallyPossible&&finite(dt)&&dt>=0.5;
    if(goodPair)observedPairs++;
    let speedMps=null,source='none';
    if(goodPair&&finite(p.speed)&&p.speed>=0&&p.speed<=MAX_SPEED){speedMps=p.speed;source='sensor';sensorFixes++;}
    else if(goodPair){const derived=distanceStep/dt;if(derived<=MAX_SPEED){speedMps=derived;source='position';calculatedFixes++;}}
    // First point of a segment may still have a raw sensor velocity, but it cannot
    // serve as a valid starting point for acceleration across that segment break.
    if(breakBefore&&finite(p.speed)&&p.speed>=0&&p.speed<=MAX_SPEED){speedMps=p.speed;source='sensor';sensorFixes++;}
    if(source!=='none')speedPairs++;
    samples.push({index:i,lat:p.lat,lon:p.lon,ts:finite(p.ts)?p.ts:null,
      seconds:totalTime,distanceM,alt:finite(p.alt)?p.alt:null,
      accuracy:finite(p.accuracy)?p.accuracy:null,
      speedMps,rawSpeedMps:speedMps,accelerationMps2:null,source,
      segment,plotSection,breakBefore:breakBefore||gap});
  }
  // Three-fix median removes isolated velocity spikes without blending across pauses.
  for(let i=1;i<samples.length-1;i++){
    const a=samples[i-1],b=samples[i],c=samples[i+1];
    if(a.segment===b.segment&&b.segment===c.segment&&
        finite(a.rawSpeedMps)&&finite(b.rawSpeedMps)&&finite(c.rawSpeedMps)){
      const median=median3(a.rawSpeedMps,b.rawSpeedMps,c.rawSpeedMps);
      // Preserve ordinary acceleration peaks; suppress only isolated large spikes.
      if(Math.abs(b.rawSpeedMps-median)>6 && Math.abs(a.rawSpeedMps-c.rawSpeedMps)<4){
        b.speedMps=median;smoothedSpeedFixes++;
      }
    }
  }
  let movingSeconds=0, stoppedSeconds=0, stops=0, stopStreak=0;
  let peakAcceleration=null, peakDeceleration=null, accelerationWeighted=0, accelerationTime=0,
    decelerationWeighted=0, decelerationTime=0, maxSpeed=null, speedSum=0, speedDuration=0;
  const finishStop=()=>{if(stopStreak>=STOP_SECONDS)stops++;stopStreak=0;};
  for(let i=0;i<samples.length;i++){
    const cur=samples[i],prev=samples[i-1];
    if(finite(cur.speedMps))maxSpeed=maxSpeed===null?cur.speedMps:Math.max(maxSpeed,cur.speedMps);
    if(!prev||cur.segment!==prev.segment||!finite(cur.speedMps)||!finite(prev.speedMps)){
      finishStop();continue;
    }
    const dt=(cur.ts-prev.ts)/1000;
    if(!finite(dt)||dt<0.5||dt>MAX_PAIR_SECONDS){finishStop();continue;}
    // Interval mean is less sensitive than a point estimate for stop detection.
    const intervalSpeed=(cur.speedMps+prev.speedMps)/2;
    if(intervalSpeed<=threshold){stoppedSeconds+=dt;stopStreak+=dt;}
    else {movingSeconds+=dt;finishStop();}
    speedSum+=intervalSpeed*dt;speedDuration+=dt;
    // A speed averaged over a long fix interval must not be compared against
    // an instantaneous next-second reading as if both were point measurements.
    const prior=samples[i-2];
    const prevDt=prior&&finite(prior.ts)&&finite(prev.ts)?(prev.ts-prior.ts)/1000:null;
    if(dt>MAX_ACCEL_INTERVAL||(finite(prevDt)&&prevDt>MAX_ACCEL_INTERVAL))continue;
    const accel=(cur.speedMps-prev.speedMps)/dt;
    if(!finite(accel)||Math.abs(accel)>MAX_ACCELERATION){noisyFixes++;continue;}
    cur.accelerationMps2=accel;accelerationPairs++;
    if(accel>=0.15){peakAcceleration=Math.max(peakAcceleration??0,accel);accelerationWeighted+=accel*dt;accelerationTime+=dt;}
    if(accel<=-0.15){peakDeceleration=Math.max(peakDeceleration??0,-accel);decelerationWeighted+=(-accel)*dt;decelerationTime+=dt;}
  }
  finishStop();
  const meaningfulSpeed=samples.filter(p=>finite(p.speedMps)).map(p=>p.speedMps).sort((a,b)=>a-b);
  const p90Speed=meaningfulSpeed.length?meaningfulSpeed[Math.min(meaningfulSpeed.length-1,Math.floor((meaningfulSpeed.length-1)*0.90))]:null;
  const elapsedSeconds=samples.length?samples[samples.length-1].seconds:0;
  const coverage=timedPairs>0?Math.round(100*observedPairs/timedPairs):0;
  const accuracyCoveragePercent=samples.length?Math.round(100*accuracyCount/samples.length):0;
  const sparseTimePercent=totalTime>0?Math.round(100*sparseSeconds/totalTime):0;
  const quality=observedPairs<2?'Insufficient':
    coverage>=80&&noisyFixes<=Math.max(2,timedPairs*.1)&&
    accuracyCoveragePercent>=70&&(accuracySum/Math.max(1,accuracyCount))<=35&&sparseTimePercent<=15?'Good GPS coverage':'Indicative';
  return {samples,summary:{distanceM,elapsedSeconds,movingSeconds,stoppedSeconds,stops,
    averageSpeedMps:speedDuration>0?speedSum/speedDuration:null,maxSpeedMps:maxSpeed,p90SpeedMps:p90Speed,
    peakAccelerationMps2:peakAcceleration,peakDecelerationMps2:peakDeceleration,
    meanAccelerationMps2:accelerationTime>0?accelerationWeighted/accelerationTime:null,
    meanDecelerationMps2:decelerationTime>0?decelerationWeighted/decelerationTime:null,
    observationSeconds:speedDuration,
    coveragePercent:coverage,timedPairs,observedPairs,speedPairs,accelerationPairs,
    sensorFixes,calculatedFixes,noisyFixes,smoothedSpeedFixes,gaps,
    sparseIntervals,sparseSeconds,sparseTimePercent,longestIntervalSeconds,accuracyCoveragePercent,
    meanAccuracyM:accuracyCount?accuracySum/accuracyCount:null,
    speedSource:sensorFixes>0&&calculatedFixes>0?'Mixed sensor + position':sensorFixes>0?'GPS sensor':calculatedFixes>0?'Position / time':'No usable speed data',
    quality,
    isManual:track?.type==='route',isDemo:!!track?.demo}};
}

export function telemetrySeries(analysis,metric='speed',axis='time',color='#10ad94'){
  const validMetric={speed:'speedMps',accel:'accelerationMps2',altitude:'alt'}[metric]||'speedMps';
  return {color,points:(analysis?.samples||[]).map(p=>({x:axis==='distance'?p.distanceM/1000:p.seconds/60,
    y:finite(p[validMetric])?p[validMetric]:null,
    segment:p.segment,index:p.index,ts:p.ts}))};
}

export function telemetryCSV(track,analysis){
  const header=['point','timestamp_iso','latitude','longitude','distance_m','active_elapsed_s',
    'speed_kmh','acceleration_m_s2','elevation_m','accuracy_m','speed_source','segment','raw_speed_kmh','speed_smoothed','interval_seconds'];
  const val=n=>finite(n)?String(Math.round(n*10000)/10000):'';
  const rows=(analysis?.samples||[]).map(s=>[s.index+1,finite(s.ts)?new Date(s.ts).toISOString():'',
    val(s.lat),val(s.lon),val(s.distanceM),val(s.seconds),val(finite(s.speedMps)?s.speedMps*3.6:null),
    val(s.accelerationMps2),val(s.alt),val(s.accuracy),s.source,s.segment,
    val(finite(s.rawSpeedMps)?s.rawSpeedMps*3.6:null),
    finite(s.rawSpeedMps)&&finite(s.speedMps)&&Math.abs(s.rawSpeedMps-s.speedMps)>0.001?'yes':'no',
    s.index&&finite(s.ts)&&finite(analysis.samples[s.index-1]?.ts)?val((s.ts-analysis.samples[s.index-1].ts)/1000):''
    ].join(','));
  return '\uFEFF'+[header.join(','),...rows].join('\r\n');
}
