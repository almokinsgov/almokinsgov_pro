import test from 'node:test';
import assert from 'node:assert/strict';
import {haversine,derive,cleanPoint,exportGeoJSON,exportGPX,routeOverlap,pointsFromGeometry,bbox} from './geo.js';
test('distance calculation and metric totals',()=>{
  const a={lat:-35.1,lon:173.2,ts:100000,alt:20},b={lat:-35.101,lon:173.2,ts:130000,alt:30};
  const m=haversine(a,b);assert.ok(m>110&&m<112);
  const s=derive({points:[a,b],mode:'drive'});assert.ok(Math.abs(s.distance-m)<1);assert.equal(s.ascent,10);assert.equal(s.elapsedMs,30000);
});
test('pause gap does not add distance, speed, or altitude gain',()=>{
 const s=derive({points:[{lat:-35,lon:173,alt:5,ts:100000},{lat:-34,lon:174,alt:500,ts:140000,breakBefore:true}],mode:'drive'});
 assert.equal(s.distance,0);assert.equal(s.ascent,0);assert.equal(s.movingMs,0);
});
test('GPX and GeoJSON export keep split lines and XML escaping',()=>{
 const t={name:'R&D <Loop>',mode:'walk',points:[{lat:1,lon:2,alt:3,ts:1000},{lat:1.01,lon:2.01,breakBefore:true,ts:2000}]};
 const g=exportGeoJSON(t);assert.equal(g.features.length,1);assert.equal(g.features[0].geometry.type,'MultiLineString');
 const xml=exportGPX(t);assert.match(xml,/R&amp;D &lt;Loop&gt;/);assert.equal((xml.match(/<trkseg>/g)||[]).length,2);
 const arr=pointsFromGeometry(g);assert.equal(arr.length,1);assert.equal(arr[0].points[0].lat,1);assert.equal(arr[0].points[1].breakBefore,true);
});
test('route similarity and coordinate cleaning',()=>{
 const a={points:[{lat:0,lon:0},{lat:.001,lon:.001}]};
 assert.equal(routeOverlap(a,a),100);assert.equal(routeOverlap(a,{points:[{lat:20,lon:20}]}),0);
 assert.equal(cleanPoint({lat:'91',lon:'2'}),null);
 assert.equal(cleanPoint({lat:'-35.1',lon:'173.2',alt:null}).alt,null);
});
test('bounding box handles very large imported datasets',()=>{
 const arr=Array.from({length:210000},(_,i)=>({lat:-35+(i%2)*.1,lon:173+(i%3)*.01}));
 const b=bbox(arr);assert.equal(b.minLat,-35);assert.equal(b.maxLat,-34.9);
});
