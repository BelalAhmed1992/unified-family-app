// تجربة التطبيق على جهاز أندرويد افتراضي مقابل خادم وهمي محلي. لا يتصل بقاعدة البيانات الحقيقية.
import {execFileSync} from 'node:child_process';import http from 'node:http';import fs from 'node:fs';import {backend} from './mock-server.mjs';
const PK='ps.abuhani.unified',adb=(...a)=>execFileSync('adb',a,{maxBuffer:5e7}),sh=(...a)=>adb('shell',...a).toString().trim(),wait=t=>new Promise(r=>setTimeout(r,t));
fs.mkdirSync('shots',{recursive:true});const shot=n=>fs.writeFileSync(`shots/${n}.png`,adb('exec-out','screencap','-p'));
let bad=0;const ok=(n,c,x='')=>{console.log((c?'PASS ':'FAIL ')+n,c?'':x);if(!c)bad++};
const until=async(f,s)=>{const t=Date.now();while(Date.now()-t<s*1000){try{if(await f())return (Date.now()-t)/1000}catch{}await wait(500)}return null};
const b=await backend(),H={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*','Access-Control-Allow-Private-Network':'true'};
/* عند قطع الشبكة تُغلق الاتصالات المفتوحة ويُرفض أي طلب جديد، فلا يصل شيء للخادم */
let down=false,tries=0;const socks=new Set();const srv=http.createServer(async(q,r)=>{if(q.method==='OPTIONS'){r.writeHead(204,{...H,'Access-Control-Allow-Headers':q.headers['access-control-request-headers']||'*'});return r.end()}let s='';for await(const c of q)s+=c;const[c,j]=await b.call(q.url,JSON.parse(s||'{}'),q.headers.authorization);r.writeHead(c,{...H,'Content-Type':'application/json'});r.end(j==null?(c===204?'':'null'):JSON.stringify(j))});srv.on('connection',k=>{if(down){tries++;return k.destroy()}socks.add(k);k.on('close',()=>socks.delete(k))});srv.listen(5178,'127.0.0.1');
const onServer=async id=>(await b.pg.query('select count(*)::int n from app_records where id=$1 and not deleted',[id])).rows[0].n;
let ws,seq=0;const js=code=>new Promise((yes,no)=>{const id=++seq,t=setTimeout(()=>no(Error('timeout: '+code.slice(0,80))),30000),h=ev=>{const m=JSON.parse(ev.data);if(m.id!==id)return;clearTimeout(t);ws.removeEventListener('message',h);m.result?.exceptionDetails?no(Error(JSON.stringify(m.result.exceptionDetails).slice(0,400))):yes(m.result?.result?.value)};ws.addEventListener('message',h);ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression:code,awaitPromise:true,returnByValue:true,replMode:true}}))});
async function open(){sh('am','start','-W','-n',PK+'/.MainActivity');const t=await until(async()=>{const pid=sh('pidof',PK).split(' ')[0];adb('forward','tcp:9333',`localabstract:webview_devtools_remote_${pid}`);const l=await(await fetch('http://127.0.0.1:9333/json')).json(),p=l.find(x=>x.type==='page');if(!p)return false;ws?.close();ws=new WebSocket(p.webSocketDebuggerUrl);await new Promise((y,n)=>{ws.onopen=y;ws.onerror=n});return await js("typeof render==='function'&&typeof db==='object'&&!!document.querySelector('#app')?.children.length")},60);if(t===null)throw Error('app did not open');await wait(1500)}
const net=async on=>{down=!on;if(down)for(const k of socks)k.destroy();if(on)adb('reverse','tcp:5178','tcp:5178');else adb('reverse','--remove-all');sh('cmd','connectivity','airplane-mode',on?'disable':'enable')};
const add=id=>js(`mutate('تجربة',()=>{const t=addTx({dir:'in',cat:'income',book:'general',amt:5,note:'${id}'});t.id='${id}'});1`);
try{
 adb('install','-r','apk/test.apk');await net(true);await wait(3000);await open();shot('1-login');
 await js(`(async()=>{const w=t=>new Promise(r=>setTimeout(r,t));if(!document.getElementById('c_n'))A.cSwap();c_n.value='مدير تجربة';c_e.value='demo@example.test';c_p.value='test-pass-1';const k=ask;ask=(a,b,c,f)=>f();A.cUp();for(let i=0;i<40&&!me;i++)await w(500);ask=k})()`);
 ok('تسجيل الدخول والإنترنت موجود',await until(()=>js('!!me'),40)!==null);await wait(2000);
 await add('on_1');const t0=await until(()=>onServer('on_1'),20);ok(`العملية تصل للخادم مباشرة (${t0} ث)`,t0!==null&&t0<8,t0);
 await net(false);const off=await until(()=>js('!navigator.onLine'),20);ok('التطبيق يعرف أن الشبكة انقطعت',off!==null);
 await add('off_1');await add('off_2');await wait(3000);ok('العمل بدون إنترنت يُحفظ على الجهاز',await js("['off_1','off_2'].every(i=>db.tx.some(t=>t.id===i))")&&!await onServer('off_1'));
 shot('2-offline');sh('am','force-stop',PK);await wait(1500);await open();
 ok('التطبيق يفتح بدون إنترنت وبنفس الحساب',await js("!!me&&!navigator.onLine"));
 ok('العمليات باقية بعد إغلاق التطبيق',await js("['on_1','off_1','off_2'].every(i=>db.tx.some(t=>t.id===i))"));
 await js("go('cash/log');1");await wait(1500);shot('3-reopened-offline');
 await net(true);const t1=await until(async()=>await onServer('off_1')&&await onServer('off_2'),60);ok(`بعد رجوع الشبكة تُرفع وحدها (${t1} ث)`,t1!==null&&t1<45,t1);
 await wait(1500);shot('4-synced');ok('لا تكرار بعد المزامنة',await onServer('off_1')===1&&await js("db.tx.filter(t=>t.id==='off_1').length")===1);
 adb('uninstall',PK);adb('install','apk/shahd.apk');await net(false);await wait(2000);await open();shot('5-real-app-offline');
 ok('النسخة النهائية تفتح وتطلب الدخول',await js("!me&&!!CLOUD.url&&!!document.querySelector('#app input')"));
}catch(x){bad++;console.log('FAIL',x.stack);try{shot('error');console.log(adb('logcat','-d','-t','200').toString().slice(-6000))}catch{}}
console.log(bad?'FAILED '+bad:'ALL PASSED');process.exit(bad?1:0);
