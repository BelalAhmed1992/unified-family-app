// فحص الاتصال بمشروع Supabase الحقيقي، قراءة فقط: node test/check-connection.mjs
import fs from 'node:fs';import vm from 'node:vm';
const c={};c.window=c;vm.runInNewContext(fs.readFileSync(new URL('../www/config.js',import.meta.url),'utf8'),c);
const{url,key}=c.CLOUD;let host='';try{host=new URL(url).host}catch{}
console.log('url format ok:',/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url),host);
console.log('public key:',/^sb_publishable_/.test(key)||(/^eyJ/.test(key)&&JSON.parse(Buffer.from(key.split('.')[1],'base64url')).role==='anon'));
if(!host||/^sb_secret_/.test(key))process.exit(1);
const base=url.replace(/\/+$/,''),go=async(n,p,o={})=>{try{const r=await fetch(base+p,{...o,signal:AbortSignal.timeout(15000),headers:{apikey:key,'Content-Type':'application/json'}});return[n,r.status,(await r.text())]}catch(x){return[n,'ERR',x.cause?.code||x.message]}};
const post=b=>({method:'POST',body:JSON.stringify(b)});
const R=await Promise.all([go('auth','/auth/v1/settings'),
 ...Object.entries({app_me:{},app_create:{p_org:'',p_name:''},app_join:{p_code:'',p_name:''},app_team:{},app_team_set:{p_user:'00000000-0000-0000-0000-000000000000',p_name:'',p_admin:false,p_active:false,p_perms:{}},app_code_reset:{},app_pull:{p_since:0,p_limit:1},app_push:{p:[]}}).map(([f,b])=>go(f,'/rest/v1/rpc/'+f,post(b))),
 ...['app_orgs','app_members','app_records'].map(t=>go('table '+t,`/rest/v1/${t}?limit=1`))]);
for(const[n,s,t]of R){if(n==='auth'&&s===200){const j=JSON.parse(t);console.log('auth 200','email login:',j.external?.email,'signup disabled:',j.disable_signup,'auto confirm:',j.mailer_autoconfirm)}else console.log(n,s,t.slice(0,170))}
