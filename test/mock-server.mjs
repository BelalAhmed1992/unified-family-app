// خادم تجريبي محلي يقلد Supabase: يشغّل schema.sql نفسه على PostgreSQL داخل الذاكرة (PGlite).
// للتجربة في المتصفح: node test/mock-server.mjs ثم افتح http://localhost:5178
import {PGlite} from '@electric-sql/pglite';import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import {fileURLToPath} from 'node:url';import {randomUUID} from 'node:crypto';
export const root=path.join(path.dirname(fileURLToPath(import.meta.url)),'..');
export async function backend(){
 const pg=new PGlite({extensions:{pgcrypto}});
 await pg.exec(`create role anon nologin;create role authenticated nologin;create schema auth;grant usage on schema auth to anon,authenticated;
  create table auth.users(instance_id uuid,id uuid primary key,aud varchar(255),role varchar(255),email varchar(255) unique,encrypted_password varchar(255),email_confirmed_at timestamptz,raw_app_meta_data jsonb,raw_user_meta_data jsonb,created_at timestamptz,updated_at timestamptz,confirmation_token varchar(255),recovery_token varchar(255),email_change_token_new varchar(255),email_change varchar(255),email_change_token_current varchar(255) default '',phone_change text default '',phone_change_token varchar(255) default '',reauthentication_token varchar(255) default '');
  create table auth.identities(provider_id text not null,user_id uuid not null references auth.users(id) on delete cascade,identity_data jsonb not null,provider text not null,last_sign_in_at timestamptz,created_at timestamptz,updated_at timestamptz,email text generated always as (lower(identity_data->>'email')) stored,id uuid primary key default gen_random_uuid(),unique(provider_id,provider));
  create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.uid',true),'')::uuid$$;`);
 const sql=fs.readFileSync(path.join(root,'supabase/schema.sql'),'utf8');await pg.exec(sql);await pg.exec(sql);// التشغيل مرتين يجب أن ينجح
 const users=new Map(),tok=new Map();
 const sess=async(id,sid)=>{const a=randomUUID(),r=randomUUID();if(!sid){sid=randomUUID();await pg.query('insert into auth.sessions values($1,$2)',[sid,id])}tok.set(a,id);tok.set(r,{id,sid});const x=(await pg.query('select email,raw_user_meta_data m from auth.users where id=$1',[id])).rows[0];return[200,{access_token:a,refresh_token:r,expires_in:3600,user:{id,email:x.email,user_metadata:x.m||{}}}]};
 const call=async(url,body,auth)=>{const u=new URL(url,'http://x'),p=u.pathname;
  if(p==='/auth/v1/signup'){if(users.has(body.email))return[422,{error_code:'user_already_exists',msg:'exists'}];const id=randomUUID();users.set(body.email,{id});await pg.query("insert into auth.users(id,email,encrypted_password,raw_user_meta_data,confirmation_token,recovery_token,email_change_token_new,email_change) values($1,$2,extensions.crypt($3,extensions.gen_salt('bf',4)),$4,'','','','')",[id,body.email,body.password,body.data]);return sess(id)}
  if(p==='/auth/v1/token'){if(body.refresh_token){const y=tok.get(body.refresh_token);return y&&(await pg.query('select 1 from auth.sessions where id=$1',[y.sid])).rows.length?sess(y.id,y.sid):[400,{msg:'bad refresh'}]}
   /* مثل Supabase: يحتاج سطر identity أو حساب تسجيل عادي، ولا يقبل NULL في خانات الرموز */
   const x=(await pg.query('select *,encrypted_password=extensions.crypt($2,encrypted_password) ok from auth.users where email=$1',[body.email,body.password])).rows[0];if(x&&['confirmation_token','recovery_token','email_change_token_new','email_change'].some(k=>x[k]===null))return[500,{msg:'Database error querying schema'}];return x?.ok?sess(x.id):[400,{error_code:'invalid_credentials',msg:'bad'}]}
  if(p==='/auth/v1/user'){const id=tok.get((auth||'').replace('Bearer ',''));if(!id)return[401,{msg:'no'}];const x=(await pg.query("update auth.users set encrypted_password=extensions.crypt($2,extensions.gen_salt('bf',4)),raw_user_meta_data=raw_user_meta_data||$3 where id=$1 returning email,raw_user_meta_data m",[id,body.password,body.data||{}])).rows[0];return[200,{id,email:x.email,user_metadata:x.m}]}
  if(p==='/auth/v1/logout')return[204,null];
  const fn=p.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];if(!fn)return[404,{message:'not found'}];
  const id=tok.get((auth||'').replace('Bearer ',''));if(auth&&!id)return[401,{message:'JWT expired'}];
  const ks=Object.keys(body||{});if(ks.some(k=>!/^[a-z_]+$/.test(k)))return[400,{message:'bad arg'}];
  try{return await pg.transaction(async t=>{await t.query(`select set_config('request.uid',$1,true)`,[id||'']);await t.exec(`set local role ${id?'authenticated':'anon'}`);
   const r=await t.query(`select public.${fn}(${ks.map((k,i)=>`${k} => $${i+1}`).join(',')}) as r`,ks.map(k=>body[k]));return[200,r.rows[0].r]})}
  catch(x){return[400,{message:x.message,code:x.code}]}};
 return{pg,call,users}}
if(process.argv[1]===fileURLToPath(import.meta.url)){const b=await backend(),www=path.join(root,'www'),T={'.html':'text/html','.js':'text/javascript','.png':'image/png','.webmanifest':'application/json'};
 http.createServer(async(q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]);
  if(q.method==='POST'||q.method==='PUT'){let s='';for await(const c of q)s+=c;const[c,j]=await b.call(q.url,JSON.parse(s||'{}'),q.headers.authorization);r.writeHead(c,{'Content-Type':'application/json'});return r.end(j==null?(c===204?'':'null'):JSON.stringify(j))}
  if(p==='/config.js'){r.writeHead(200,{'Content-Type':'text/javascript'});return r.end(`window.CLOUD={url:location.origin,key:'local-test'}`)}
  const f=path.normalize(path.join(www,p==='/'?'index.html':p));if(!f.startsWith(www)||!fs.existsSync(f)||p==='/sw.js'){r.writeHead(404);return r.end()}
  r.writeHead(200,{'Content-Type':T[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)}).listen(5178,'127.0.0.1',()=>console.log('http://localhost:5178'))}
