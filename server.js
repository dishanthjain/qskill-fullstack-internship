import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import handler from './lib/handler.js';
const root=resolve('public'), port=Number(process.env.PORT||3000);
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};
const server=http.createServer(async(req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname.startsWith('/api/'))return handler(req,res);
 const file=resolve(root,'.'+(['/', '/shop','/jobs','/learn'].includes(pathname)?'/index.html':pathname));
 if(!file.startsWith(root+'/')){res.writeHead(403);return res.end('Forbidden')}
 try{const bytes=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});res.end(bytes)}catch{res.writeHead(404);res.end('Not found')}
});
server.listen(port,()=>console.log('QSkill projects running at http://localhost:'+server.address().port));
