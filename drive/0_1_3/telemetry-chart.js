// Local canvas telemetry plots. No remote charting library.
import {finite} from './geo.js';
const PAD={left:62,right:18,top:18,bottom:30};
export function metricValue(point,metric){return metric==='accel'?point.accelerationMps2:metric==='altitude'?point.alt:point.speedMps;}
export function axisValue(point,axis,units='metric'){return axis==='distance'?point.distanceM/(units==='imperial'?1609.344:1000):point.seconds/60;}
export function plotXMax(analyses,axis,units='metric'){let max=0;for(const a of analyses){const last=a?.samples?.at(-1);if(last)max=Math.max(max,axisValue(last,axis,units));}return Math.max(max,axis==='distance'?0.01:0.1);}
export function telemetryPointerValue(canvas,clientX,xMax){const b=canvas.getBoundingClientRect();return Math.max(0,Math.min(1,(clientX-b.left-PAD.left)/Math.max(1,b.width-PAD.left-PAD.right)))*xMax;}
export function nearestSample(analysis,axis,target,units='metric'){const pts=analysis?.samples||[];if(!pts.length)return null;
  let lo=0,hi=pts.length-1;
  while(lo<hi){const mid=Math.floor((lo+hi)/2);if(axisValue(pts[mid],axis,units)<target)lo=mid+1;else hi=mid;}
  return lo&&Math.abs(axisValue(pts[lo-1],axis,units)-target)<Math.abs(axisValue(pts[lo],axis,units)-target)?pts[lo-1]:pts[lo];
}
const nf=n=>Number(n).toLocaleString('en-NZ',{maximumFractionDigits:1});
function paintBlank(ctx,w,h,text){ctx.fillStyle='#9ba9b5';ctx.font='12px system-ui';ctx.textAlign='center';ctx.fillText(text,w/2,h/2);}
export function paintTelemetry(canvas,series,{metric='speed',axis='time',units='metric',cursor=null,xMax=null}={}){
  if(!canvas)return;
  const b=canvas.getBoundingClientRect(),w=Math.max(1,b.width),h=Math.max(1,b.height),ratio=Math.min(2,window.devicePixelRatio||1);
  canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
  const ctx=canvas.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
  const convert=metric==='speed'?(units==='imperial'?2.236936:3.6):metric==='altitude'?(units==='imperial'?3.28084:1):1;
  // Never duplicate large 200k-point recordings on every pointer movement.
  const entries=(series||[]).map(s=>({color:s.color||'#11b398',samples:s.analysis?.samples||[]}));
  let validCount=0,minY=metric==='accel'?-0.6:0,maxY=metric==='accel'?0.6:2;
  for(const entry of entries){for(const sample of entry.samples){
    const value=metricValue(sample,metric);if(!finite(value))continue;
    validCount++;const y=value*convert;minY=Math.min(minY,y);maxY=Math.max(maxY,y);
  }}
  if(validCount<2){paintBlank(ctx,w,h,'Not enough timestamped telemetry to plot');return;}
  const right=Math.max(1,w-PAD.right),bottom=Math.max(PAD.top+1,h-PAD.bottom),plotH=bottom-PAD.top,plotW=Math.max(1,right-PAD.left);
  if(metric==='accel'){const abs=Math.max(Math.abs(minY),Math.abs(maxY))*1.15;minY=-abs;maxY=abs;}
  else maxY=maxY*1.1+0.01;
  let maxX=finite(xMax)?xMax:0.001;
  for(const entry of entries){const last=entry.samples.at(-1);if(last)maxX=Math.max(maxX,axisValue(last,axis,units));}
  const sx=x=>PAD.left+plotW*(x/maxX),sy=y=>PAD.top+(maxY-y)/(maxY-minY)*plotH;
  ctx.font='10px system-ui';ctx.textAlign='right';ctx.lineWidth=1;ctx.strokeStyle='#eaf0f3';ctx.fillStyle='#8c9daa';
  for(let i=0;i<=4;i++){const y=PAD.top+i*plotH/4;ctx.beginPath();ctx.moveTo(PAD.left,y);ctx.lineTo(right,y);ctx.stroke();ctx.fillText(nf(maxY-(maxY-minY)*i/4),PAD.left-8,y+3);}
  if(minY<0&&maxY>0){ctx.save();ctx.setLineDash([4,5]);ctx.strokeStyle='#aebdc5';const y=sy(0);ctx.beginPath();ctx.moveTo(PAD.left,y);ctx.lineTo(right,y);ctx.stroke();ctx.restore();}
  ctx.textAlign='center';ctx.fillStyle='#8c9daa';for(let i=0;i<=4;i++){const x=PAD.left+plotW*i/4;ctx.fillText(`${nf(maxX*i/4)}${axis==='distance'?(units==='imperial'?' mi':' km'):' min'}`,x,h-8);}
  ctx.save();ctx.rect(PAD.left,PAD.top,plotW,plotH);ctx.clip();
  for(const series of entries){
    // Reduction keeps one most extreme positive and negative sample in each horizontal bin.
    // This retains hard acceleration/braking events that simple stride sampling can hide.
    const bins=new Map();const budget=Math.max(100,Math.round(plotW*1.8));
    for(const sample of series.samples){
      const y=metricValue(sample,metric),x=axisValue(sample,axis,units);
      if(!finite(y)||!finite(x))continue;
      const k=Math.max(0,Math.min(budget,Math.floor(x/maxX*budget)));let bin=bins.get(k);
      if(!bin){const p={x,y,segment:sample.plotSection??sample.segment};bin={first:p,last:p,min:p,max:p};bins.set(k,bin);}
      else{
        if(y<bin.min.y)bin.min={x,y,segment:sample.plotSection??sample.segment};
        if(y>bin.max.y)bin.max={x,y,segment:sample.plotSection??sample.segment};
        bin.last={x,y,segment:sample.plotSection??sample.segment};
      }
    }
    const reduced=[];
    for(const bin of bins.values()){
      const chosen=[bin.first,bin.min,bin.max,bin.last].sort((a,b)=>a.x-b.x);
      for(const p of chosen){if(!reduced.length||reduced.at(-1)!==p)reduced.push(p);}
    }
    ctx.beginPath();let prev=null;
    for(const p of reduced){const x=sx(p.x),y=sy(p.y*convert);if(!prev||prev.segment!==p.segment||p.x<prev.x)ctx.moveTo(x,y);else ctx.lineTo(x,y);prev=p;}
    ctx.strokeStyle=series.color;ctx.lineWidth=2.2;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke();
  }
  if(finite(cursor)){
    const x=sx(cursor);ctx.strokeStyle='#375065';ctx.lineWidth=1;ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(x,PAD.top);ctx.lineTo(x,bottom);ctx.stroke();ctx.setLineDash([]);
  }
  ctx.restore();
  // Explicit units on the Y axis.
  ctx.fillStyle='#6c8596';ctx.font='bold 10px system-ui';ctx.textAlign='left';
  ctx.fillText(metric==='speed'?(units==='imperial'?'mph':'km/h'):metric==='altitude'?(units==='imperial'?'ft':'m'):'m/s²',PAD.left+5,12);
}
