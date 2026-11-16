import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeTrack,telemetryCSV} from './analytics.js';
import {nearestSample,plotXMax} from './telemetry-chart.js';
const mk=(speed,sec,i,opts={})=>({lat:-35.11+i*.00001,lon:173.26,ts:1_750_000_000_000+sec*1000,speed,accuracy:5,...opts});

test('acceleration and braking are derived from velocity change over time',()=>{
  const points=[mk(0,0,0),mk(2,2,1),mk(4,4,2),mk(6,6,3),mk(4,8,4),mk(2,10,5),mk(0,12,6)];
  const a=analyzeTrack({type:'recording',mode:'drive',points});
  assert.equal(a.summary.peakAccelerationMps2,1);
  assert.equal(a.summary.peakDecelerationMps2,1);
  assert.equal(a.summary.meanAccelerationMps2,1);
  assert.equal(a.summary.meanDecelerationMps2,1);
  assert.equal(a.summary.maxSpeedMps,6);
  assert.equal(a.samples.at(-1).seconds,12);
  assert.equal(a.summary.sensorFixes,7);
  assert.equal(a.summary.quality,'Good GPS coverage');
});

test('stops are counted only after five seconds, and moving time excludes stops',()=>{
  const points=[mk(0,0,0),mk(0,2,1),mk(0,4,2),mk(0,6,3),mk(2,8,4),mk(2,10,5)];
  const a=analyzeTrack({type:'recording',mode:'drive',points}).summary;
  assert.equal(a.stoppedSeconds,6);
  assert.equal(a.movingSeconds,4);
  assert.equal(a.stops,1);
  assert.equal(a.observationSeconds,10);
});

test('pauses and GPS outages do not generate phantom acceleration or stop time',()=>{
  const points=[mk(0,0,0),mk(5,5,1),mk(30,105,2,{breakBefore:true}),mk(32,110,3),mk(5,200,4),mk(6,205,5)];
  const a=analyzeTrack({type:'recording',points});
  assert.equal(a.summary.gaps,1);
  assert.equal(a.summary.accelerationPairs,1); // Do not infer acceleration immediately after a sparse GPS interval.
  assert.equal(a.samples[2].seconds,5);
  assert.equal(a.samples[4].accelerationMps2,null);
  assert.ok(a.summary.observationSeconds<=15);
  assert.ok(a.summary.peakAccelerationMps2<=1);
});

test('implausible position teleport does not inflate speed or total analysed distance',()=>{
  const points=[mk(null,0,0),mk(null,2,1,{lat:-34}),mk(null,4,2,{lat:-34.00001})];
  const a=analyzeTrack({type:'recording',points});
  assert.ok(a.summary.distanceM<10);
  assert.ok(a.summary.noisyFixes>0);
  assert.equal(a.samples[1].speedMps,null);
});

test('untimed manual track has no invented speed or acceleration',()=>{
  const a=analyzeTrack({type:'route',points:[{lat:-35,lon:173},{lat:-35.1,lon:173.1}]});
  assert.equal(a.summary.maxSpeedMps,null);
  assert.equal(a.summary.peakAccelerationMps2,null);
  assert.equal(a.summary.quality,'Insufficient');
  assert.equal(a.summary.observationSeconds,0);
});

test('CSV contains per-point acceleration and no value for missing metrics',()=>{
  const t={points:[mk(0,0,0),mk(4,2,1),mk(8,4,2)]};
  const a=analyzeTrack(t);
  const csv=telemetryCSV(t,a);
  assert.ok(csv.startsWith('\uFEFFpoint,timestamp_iso'));
  assert.equal(csv.trim().split('\r\n').length,4);
  assert.ok(csv.includes('speed_kmh,acceleration_m_s2'));
});

test('chart inspection supports time and distance axes',()=>{
  const analysis=analyzeTrack({points:[mk(0,0,0),mk(4,2,1),mk(8,4,2)]});
  assert.equal(nearestSample(analysis,'time',2/60).index,1);
  assert.equal(plotXMax([analysis],'time'),4/60<0.1?0.1:4/60);
  assert.equal(nearestSample(analysis,'distance',999).index,2);
});

test('long recordings do not require recursive or spread-array reduction',()=>{
  const points=Array.from({length:25000},(_,i)=>mk(i%20, i*2,i));
  const a=analyzeTrack({points});
  assert.equal(a.samples.length,25000);
  assert.ok(a.summary.speedPairs>24000);
});

test('telemetry painter handles a long recording with a bounded plot',async()=>{
  const {paintTelemetry}=await import('./telemetry-chart.js');
  const points=Array.from({length:12000},(_,i)=>mk(Math.max(0,5+4*Math.sin(i/18)),i*2,i));
  const a=analyzeTrack({points});
  globalThis.window={devicePixelRatio:1};
  let strokes=0;
  const canvas={getBoundingClientRect:()=>({width:640,height:220,left:0}),
    getContext:()=>({setTransform(){},fillRect(){},fillText(){},beginPath(){},moveTo(){},lineTo(){},stroke(){strokes++;},
      save(){},restore(){},setLineDash(){},rect(){},clip(){}})};
  paintTelemetry(canvas,[{analysis:a,color:'#00aa99'}],{metric:'accel',axis:'time'});
  assert.ok(strokes>0);
  assert.equal(canvas.width,640);
  delete globalThis.window;
});


test('sparse fixes and missing exported accuracy are marked indicative',()=>{
  const points=[mk(null,0,0,{accuracy:null}),mk(null,18,1,{accuracy:null}),
    mk(null,19,2,{accuracy:null}),mk(null,20,3,{accuracy:null})];
  const a=analyzeTrack({type:'recording',mode:'drive',points});
  assert.equal(a.summary.sparseIntervals,1);
  assert.equal(a.summary.sparseSeconds,18);
  assert.equal(a.summary.accuracyCoveragePercent,0);
  assert.equal(a.summary.quality,'Indicative');
  assert.equal(a.samples[2].accelerationMps2,null);
  assert.notEqual(a.samples[0].plotSection,a.samples[1].plotSection);
  assert.equal(a.samples[1].plotSection,a.samples[2].plotSection);
});

test('isolated speed spikes are labelled as corrected in CSV',()=>{
  const points=[mk(5,0,0),mk(5,1,1),mk(20,2,2),mk(5,3,3),mk(5,4,4)];
  const analysis=analyzeTrack({points});
  assert.equal(analysis.summary.smoothedSpeedFixes,1);
  const csv=telemetryCSV({points},analysis);
  assert.match(csv,/raw_speed_kmh,speed_smoothed,interval_seconds/);
  assert.match(csv,/,yes,1/);
});
