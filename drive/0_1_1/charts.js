import {finite} from './geo.js';
const money = n => Number(n).toLocaleString('en-NZ',{maximumFractionDigits:1});
export function paintChart(canvas, series, options = {}) {
  if (!canvas) return;
  const b=canvas.getBoundingClientRect(), width=Math.max(1,b.width), height=Math.max(1,b.height);
  const dpr=Math.min(window.devicePixelRatio||1,2);
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
  const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
  const data=(series||[]).map(s=>({...s,points:(s.points||[]).filter(p=>finite(p.x)&&finite(p.y))})).filter(s=>s.points.length>1);
  if (!data.length) {ctx.font='12px system-ui';ctx.fillStyle='#a0aeb7';ctx.textAlign='center';ctx.fillText(options.empty||'No elevation data available yet',width/2,height/2);return;}
  const PAD={left:58,right:22,top:17,bottom:30};
  const plotW=Math.max(1,width-PAD.left-PAD.right),plotH=Math.max(1,height-PAD.top-PAD.bottom);
  const maxX=Math.max(1,...data.map(s=>s.points[s.points.length-1].x));
  let minY=Infinity,maxY=-Infinity;for(const series of data){for(const pt of series.points){minY=Math.min(minY,pt.y);maxY=Math.max(maxY,pt.y);}}
  const extent=Math.max(15,(maxY-minY)*.16);minY-=extent;maxY+=extent;
  const sx=x=>PAD.left+x/maxX*plotW;
  const sy=y=>PAD.top+(maxY-y)/(maxY-minY)*plotH;
  ctx.font='10px system-ui';ctx.textAlign='right';ctx.strokeStyle='#edf2f3';ctx.fillStyle='#8295a2';ctx.lineWidth=1;
  for(let i=0;i<=3;i++){const y=PAD.top+i*plotH/3;ctx.beginPath();ctx.moveTo(PAD.left,y);ctx.lineTo(PAD.left+plotW,y);ctx.stroke();ctx.fillText(`${money(maxY-(maxY-minY)*i/3)}${options.ySuffix||' m'}`,PAD.left-8,y+3);}
  ctx.textAlign='center';
  for(let i=0;i<=4;i++){const x=PAD.left+i*plotW/4;ctx.fillText(`${money(maxX*i/4)}${options.xSuffix||' km'}`,x,height-8);}
  for (const entry of data) {
    const stride=Math.max(1,Math.floor(entry.points.length/Math.max(500,Math.ceil(plotW*2))));
    const pts=entry.points.filter((_,i)=>i%stride===0||i===entry.points.length-1);
    ctx.beginPath();pts.forEach((p,i)=>{const x=sx(p.x),y=sy(p.y);i?ctx.lineTo(x,y):ctx.moveTo(x,y);});
    ctx.strokeStyle=entry.color||'#17b697';ctx.lineWidth=2.5;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();
    if (entry.fill && data.length===1) {const end=pts.at(-1),start=pts[0];ctx.lineTo(sx(end.x),PAD.top+plotH);ctx.lineTo(sx(start.x),PAD.top+plotH);ctx.closePath();const grad=ctx.createLinearGradient(0,PAD.top,0,PAD.top+plotH);grad.addColorStop(0,'rgba(23,182,151,.2)');grad.addColorStop(1,'rgba(23,182,151,0)');ctx.fillStyle=grad;ctx.fill();}
  }
}
export function elevationSeries(track,color='#12bda0') {
  let d=0;
  const pts=[];
  for(let i=0;i<(track?.points||[]).length;i++){
    const p=track.points[i],prev=track.points[i-1];
    if(prev&&!p.breakBefore){const R=6371008.8,rad=Math.PI/180;const z=Math.sin((p.lat-prev.lat)*rad/2)**2+Math.cos(p.lat*rad)*Math.cos(prev.lat*rad)*Math.sin((p.lon-prev.lon)*rad/2)**2;d+=2*R*Math.atan2(Math.sqrt(z),Math.sqrt(1-z));}
    if(finite(p.alt)) pts.push({x:d/1000,y:p.alt});
  }
  return {points:pts,color,fill:true};
}
export function timeSeries(track, color) {
  const pts=[],start=track.points.find(p=>finite(p.ts))?.ts;
  if(!finite(start)) return {points:[],color};
  let d=0,pausedGap=0;
  for(let i=0;i<track.points.length;i++){
    const p=track.points[i],prev=track.points[i-1];
    if(prev&&p.breakBefore&&finite(prev.ts)&&finite(p.ts))pausedGap+=Math.max(0,p.ts-prev.ts);
    if(prev&&!p.breakBefore){const R=6371008.8,rad=Math.PI/180;const z=Math.sin((p.lat-prev.lat)*rad/2)**2+Math.cos(p.lat*rad)*Math.cos(prev.lat*rad)*Math.sin((p.lon-prev.lon)*rad/2)**2;d+=2*R*Math.atan2(Math.sqrt(z),Math.sqrt(1-z));}
    if(finite(p.ts)&&p.ts>=start)pts.push({x:d/1000,y:Math.max(0,p.ts-start-pausedGap)/60000});
  }
  return {points:pts,color};
}
