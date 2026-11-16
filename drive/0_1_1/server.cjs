// Dependency-free local HTTP server; localhost is considered secure for GPS/PWA.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const ROOT=__dirname, PORT=Number(process.env.PORT)||8787;
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml','.md':'text/markdown'};
http.createServer((req,res)=>{
  let pathname;try{pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);}catch{res.writeHead(400);res.end('Bad request');return;}
  if(pathname==='/'||pathname==='') pathname='/index.html';
  const full=path.resolve(ROOT,'.'+pathname);
  if(!full.startsWith(ROOT+path.sep)){res.writeHead(403);res.end('Forbidden');return;}
  fs.stat(full,(err,st)=>{
    if(err||!st.isFile()){res.writeHead(404);res.end('Not found');return;}
    res.writeHead(200,{'Content-Type':mime[path.extname(full)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    fs.createReadStream(full).pipe(res);
  });
}).listen(PORT,'127.0.0.1',()=>console.log(`RoadTrace v0.1.1 running: http://localhost:${PORT}/`));
