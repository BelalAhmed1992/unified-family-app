// يفتح التطبيق الحقيقي (المربوط بـ Supabase) على هذا الكمبيوتر: npm run web ثم http://localhost:5180
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import {fileURLToPath} from 'node:url';
const www=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','www'),T={'.html':'text/html','.js':'text/javascript','.png':'image/png','.webmanifest':'application/manifest+json'};
http.createServer((q,r)=>{let p='';try{p=decodeURIComponent(q.url.split('?')[0])}catch{}const f=path.join(www,p==='/'?'index.html':p);
 if(!f.startsWith(www+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){r.writeHead(404);return r.end()}
 r.writeHead(200,{'Content-Type':T[path.extname(f)]||'application/octet-stream','Cache-Control':'no-cache'});fs.createReadStream(f).pipe(r)}).listen(5180,'127.0.0.1',()=>console.log('http://localhost:5180'));
