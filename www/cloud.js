/* ===== الربط بقاعدة البيانات والمزامنة =====
   يعمل التطبيق من نسخة الجهاز دائماً. shadow = آخر نسخة معروفة من الخادم لكل سجل،
   والفرق بينها وبين db هو ما ينتظر الرفع. عند تعديل نفس السجل من جهازين تُدمج الحقول. */
window.Cloud=(()=>{
const cfg=window.CLOUD||{},on=!!(cfg.url&&cfg.key),base=String(cfg.url||'').replace(/\/+$/,'');
const COLLS=['settings','people','items','books','buildings','leases','cycles','buys','charges','sales','tx','proofs','aids','aidr','templates','log'];
const LOCAL=['theme','lastBackup','rollR'];/* إعدادات تخص الجهاز نفسه */
let S=null,shadow={},busy=null,again=false,state='',pendingN=0,team=null,timer=0,screen='login',saving=Promise.resolve();
const st=x=>x===undefined?'':JSON.stringify(x,(k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(y=>[y,v[y]])):v);
const clone=x=>JSON.parse(JSON.stringify(x));
const ERR={SELF:'لا يمكنك حذف حسابك الذي تعمل منه',NO_USER:'هذا المستخدم محذوف بالفعل',NO_FUND:'أنت غير مسجل كمشترك في الصندوق',TOO_MANY:'لديك إشعارات كثيرة بانتظار التأكيد. انتظر رد أمين الصندوق',BAD_PROOF:'بيانات الإشعار غير صحيحة، راجع الشهر والمبلغ والصورة',PHONE_USED:'رقم الجوال مستخدم لحساب آخر. اكتب رقماً غيره',BAD_PHONE:'رقم الجوال غير صحيح',EMAIL_ACCOUNT:'هذا الحساب يدخل بالبريد، وصاحبه يغيّر كلمة المرور بنفسه',same_password:'اختر كلمة مرور مختلفة عن الحالية',NO_PERSON:'هذا الشخص لم يصل للخادم بعد. زامن ثم حاول مرة أخرى',LINKED:'له حساب بالفعل',NOT_MEMBER:'حسابك غير مفعّل بهذه العائلة',ALREADY_MEMBER:'حسابك مرتبط بعائلة أصلاً',BAD_CODE:'رمز الدعوة غير صحيح',BAD_NAME:'اكتب الاسم كاملاً',NOT_ADMIN:'هذا الإجراء للمدير فقط',LAST_ADMIN:'لازم يبقى مدير واحد فعّال على الأقل',invalid_credentials:'رقم الجوال أو كلمة المرور غير صحيحة',email_not_confirmed:'أكّد بريدك من الرسالة التي وصلتك ثم سجّل الدخول',user_already_exists:'هذا البريد مسجل، اختر تسجيل الدخول',weak_password:'كلمة المرور ضعيفة، استخدم 8 خانات على الأقل',over_email_send_rate_limit:'محاولات كثيرة، انتظر قليلاً'};
const msg=x=>ERR[x.code]||ERR[x.message]||(x.net?'لا يوجد اتصال بالإنترنت':'خطأ من الخادم: '+x.message);

async function http(path,body,token,method='POST'){let r;const c=new AbortController(),t=setTimeout(()=>c.abort(),30000);
 try{r=await fetch(base+path,{method,signal:c.signal,headers:{'Content-Type':'application/json',apikey:cfg.key,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body||{})});
  const x=await r.text();let j=null;try{j=x?JSON.parse(x):null}catch{}
  if(!r.ok){const er=Error(j?.message||j?.msg||j?.error_description||'HTTP '+r.status);er.code=j?.error_code||j?.code;er.status=r.status;throw er}return j}
 catch(x){if(!x.status){x.net=true}throw x}finally{clearTimeout(t)}}
const keep=()=>store.set('cloud',S);
const setSess=j=>{S={...S,access:j.access_token,refresh:j.refresh_token,exp:Date.now()+(j.expires_in||3600)*1000,uid:j.user?.id||S?.uid,email:j.user?.email||S?.email,meta:j.user?.user_metadata||S?.meta||{}}};
/* الدخول برقم الجوال: بريد داخلي ثابت لا يُرسل إليه شيء. من لديه بريد يكتبه كما هو */
const DOM='@phone.invalid',mail=x=>x.includes('@')?x:local(x)+DOM,byPhone=m=>String(m||'').endsWith(DOM);
const pwd=(x,m)=>byPhone(m)?x.replace(/[٠-٩۰-۹]/g,latin):x;/* أرقام عربية أو إنجليزية سواء */
const grant=(m,p)=>http('/auth/v1/token?grant_type=password',{email:m,password:pwd(p,m)});
/* الدخول المباشر: المتصفح يسأل المستخدم مرة هل يحفظ كلمة المرور، ثم يعطيها للنظام عند الفتح. لا نحفظها نحن في أي مكان */
const CR=()=>typeof PasswordCredential==='function'&&navigator.credentials?.get?navigator.credentials:null,loginId=()=>byPhone(S?.email)?S.email.replace(DOM,''):S?.email||'';
const savePw=async p=>{try{const c=CR(),id=loginId();if(c&&id)await c.store(new PasswordCredential({id,password:p,name:S.me?.name||id}))}catch{}};
let quit=false;/* بعد تسجيل الخروج لا دخول تلقائي حتى تُفتح الصفحة من جديد */
async function autoIn(){const c=CR(),free=()=>!quit&&!me&&!S?.access&&screen==='login'&&!val('c_e')&&!val('c_p');if(!c||!free())return;let k=null;try{k=await c.get({password:true,mediation:'optional'})}catch{}
 if(k?.type!=='password'||!k.password||!free())return;await run(async busy=>{busy();toast('جارٍ الدخول بكلمة المرور المحفوظة…');setSess(await grant(mail(k.id),k.password));await after()})}
let refreshing=null;
const refresh=()=>refreshing??=(async()=>{try{setSess(await http('/auth/v1/token?grant_type=refresh_token',{refresh_token:S.refresh}));await keep()}
 catch(x){if([400,401,403].includes(x.status)){S.access=S.refresh='';await keep();me=null;screen='login';render();toast('انتهت الجلسة، سجّل الدخول من جديد. بياناتك محفوظة على الجهاز',1);setTimeout(autoIn,300)}throw x}finally{refreshing=null}})();
async function rpc(fn,args){if(!S?.access)throw Error('NO_AUTH');if(S.exp-Date.now()<60000)await refresh();
 try{return await http('/rest/v1/rpc/'+fn,args,S.access)}catch(x){if(x.status!==401)throw x;await refresh();return http('/rest/v1/rpc/'+fn,args,S.access)}}

/* قاعدة لم يُشغّل عليها ملف schema.sql المحدّث: المشتريات تنتظر على الجهاز بدل أن تُرفض */
const old=()=>on&&!!me&&!(S?.me?.v>=2);
/* ===== المقارنة والدمج ===== */
const strip=(c,x)=>{if(c!=='settings')return x;const o={...x};LOCAL.forEach(k=>delete o[k]);return o};
const rows=c=>c==='settings'?[{id:'main',o:db.settings}]:(db[c]||[]).map(o=>({id:o.id,o}));
function diff(){const up=[],del=[];
 for(const c of COLLS){if(c==='settings'&&!can('settings')||c==='buys'&&old()||c==='proofs'&&!(S?.me?.v>=6)||(c==='aids'||c==='aidr')&&!(S?.me?.v>=8))continue;const seen=new Set();
  for(const{id,o}of rows(c)){if(!id)continue;seen.add(id);const s=shadow[c+'|'+id],d=strip(c,o);if(!s||s.del||(c!=='log'&&st(s.d)!==st(d)))up.push({c,id,base:s?.rev||0,d:clone(d)})}
  if(c==='log'||c==='settings')continue;
  for(const k in shadow)if(!shadow[k].del&&k.startsWith(c+'|')){const id=k.slice(c.length+1);if(!seen.has(id))del.push({c,id,base:shadow[k].rev,del:true})}}
 /* أرقام السندات القديمة ترفع بترتيبها حتى لا تتغير، وحذف الأشخاص يأتي أخيراً */
 const no=x=>x.c==='tx'&&typeof x.d.no==='number'?x.d.no:0;up.sort((a,b)=>COLLS.indexOf(a.c)-COLLS.indexOf(b.c)||no(a)-no(b));
 del.sort((a,b)=>(a.c==='people')-(b.c==='people'));return[...up,...del]}
const into=(o,d)=>{for(const k in o)if(!(k in d)&&!LOCAL.includes(k))delete o[k];return Object.assign(o,clone(d))};/* في نفس الكائن، لأن نموذجاً مفتوحاً قد يشير إليه */
function applyRows(list,mine){let changed=false,foreign=false;const maps={},gone={};
 for(const r of list){const{c,id}=r,k=c+'|'+id;if(!COLLS.includes(c))continue;const s=shadow[k],b=s&&!s.del?s.d:null;
  if(c==='settings'){const cur=strip(c,db.settings);let d=r.d;if(b&&st(cur)!==st(b)){d={...r.d};for(const f in cur)if(st(cur[f])!==st(b[f]))d[f]=cur[f]}if(st(cur)!==st(d)){into(db.settings,d);changed=foreign=true}shadow[k]={rev:r.rev,d:r.d};continue}
  const m=maps[c]??=new Map(db[c].map(o=>[o.id,o])),loc=m.get(id);
  if(r.del){if(loc){m.delete(id);changed=true;gone[c]=1;if(!mine.has(r.rev))foreign=true}shadow[k]={rev:r.rev,del:true};continue}
  const dirty=loc?!b||st(loc)!==st(b):!!b;
  if(!loc){if(!dirty){m.set(id,clone(r.d));gone[c]=1;changed=true;if(!mine.has(r.rev))foreign=true}}
  else{let d=r.d;if(dirty){if(!b)d={...r.d,...loc};else{d={};for(const f of new Set([...Object.keys(r.d),...Object.keys(loc)])){const v=st(loc[f])===st(b[f])?r.d[f]:loc[f];if(v!==undefined)d[f]=v}}if(r.d.no!==undefined)d.no=r.d.no}
   if(st(loc)!==st(d)){into(loc,d);changed=true;if(!mine.has(r.rev))foreign=true}}
  shadow[k]={rev:r.rev,d:r.d}}
 for(const c in gone)db[c]=[...maps[c].values()];
 if(gone.log){db.log.sort((a,b)=>b.t-a.t);db.log.length=Math.min(db.log.length,600)}
 if(changed)IX=null;if(foreign)undoSnap=null;/* التراجع بعد وصول تغييرات غيرك كان سيلغيها */
 return changed}

/* db يُحفظ قبل shadow دائماً: لو انقطع الحفظ بالنصف يُعاد الدمج بأمان */
const saveAll=()=>{persist(true);const s=clone(shadow),m=clone(S);return saving=q.then(()=>store.set('shadow',s)).then(()=>store.set('cloud',m)).catch(()=>{})};
const setMe=m=>{S.me=m;me={id:m.id,name:m.name,admin:m.admin,perms:m.perms||{},link:m.pid?{pid:m.pid,k:m.k||''}:null}};
async function pull(mine){let rv=0,any=false,full=false,seen=new Set();
 if(S.nc!==COLLS.length){S.nc=COLLS.length;S.cursor=0}/* نسخة أقدم من التطبيق كانت تتجاوز سجلات الأنواع الجديدة */
 for(;;){const r=await rpc('app_pull',{p_since:S.cursor||0,p_limit:150});
  const pk=st([r.me.admin,r.me.perms]);if(S.pk!==pk&&!full){const had=S.pk;S.pk=pk;setMe(r.me);any=true;if(had){full=true;S.cursor=0;continue}}
  if(st(S.me)!==st({...r.me,rev:S.me?.rev})){any=true}rv=r.me.rev;setMe({...r.me,rev:0});
  r.rows.forEach(x=>seen.add(x.c+'|'+x.id));any=applyRows(r.rows,mine)||any;if(r.rows.length)S.cursor=r.rows.at(-1).rev;if(!r.more)break}
 if(full)for(const k in shadow)if(!seen.has(k)&&!k.startsWith('log|')){const i=k.indexOf('|'),c=k.slice(0,i),id=k.slice(i+1);if(c!=='settings'){db[c]=db[c].filter(o=>o.id!==id);IX=null}delete shadow[k]}
 /* بيانات صاحب الحساب تُحفظ وحدها ولا تختلط بدفاتر العمل */
 const mk=me.link&&S.me.v>=4?[rv,me.link.pid,me.link.k].join('|'):'';if(mk!==(S.mineKey||'')){S.mine=mk?await rpc('app_mine'):null;S.mineKey=mk;any=true}
 return any}
async function deny(x){const k=x.c+'|'+x.id,s=shadow[k];if(x.c==='settings'){if(s)into(db.settings,s.d);return}
 const l=db[x.c],i=l.findIndex(o=>o.id===x.id);const old=await store.get('denied')||[];old.push({at:new Date().toISOString(),...x});await store.set('denied',old.slice(-200));
 if(s&&!s.del)i>=0?into(l[i],s.d):l.push(clone(s.d));else if(i>=0)l.splice(i,1);IX=null}
async function push(mine){const all=diff();if(!all.length)return false;let i=0,denied=0;
 while(i<all.length){const b=[];let size=0;while(i<all.length&&b.length<200&&(!b.length||size<1.5e6)){size+=all[i].d?.img?.length||400;b.push(all[i++])}
  const res=await rpc('app_push',{p:b});
  for(let j=0;j<res.length;j++){const r=res[j],x=b[j],k=x.c+'|'+x.id;if(r.s==='ok'){shadow[k]=x.del?{rev:r.rev,del:true}:{rev:r.rev,d:x.d};mine.add(r.rev)}else if(r.s==='denied'){denied++;await deny(x)}}
  await saveAll()}
 if(denied)toast(`رفض الخادم ${denied} تعديل: ليس لديك صلاحية، أو الشخص عليه حركات من جهاز آخر`,1);return true}
function sync(){if(!on||!S?.access||!S.linked||!me)return Promise.resolve();if(busy){again=true;return busy}
 return busy=(async()=>{const mine=new Set();let ch=false;setState('…');try{do{again=false;for(let n=0;n<4;n++){ch=await pull(mine)||ch;if(!await push(mine)){break}}}while(again);await saveAll();setState('ok')}
  catch(x){if(x.message==='NOT_MEMBER'){await drop();setState('');toast('أوقف المدير حسابك على هذه العائلة',1)}else{setState(x.net?'off':'err');if(!x.net)console.error(x);if(S?.linked)await saveAll()}ch=true}
  finally{busy=null}if(ch&&me)render()})()}
function setState(s){if(s!=='…'||!state)state=s;pendingN=me?diff().filter(x=>x.c!=='log').length:0;const c=document.getElementById('sync');if(c)c.outerHTML=chip()}
const chip=()=>{if(!on||!me)return'';const n=pendingN?` (${pendingN})`:'';const[t,k]=state==='ok'?['متزامن','g']:state==='off'?['بدون إنترنت'+n,'o']:state==='err'?['تعذرت المزامنة'+n,'r']:['مزامنة…','b'];return`<button id="sync" class="tag ${k}" data-a="cSync" title="مزامنة الآن">${t}</button>`};

/* ===== الدخول والربط ===== */
async function attach(m){/* العائلة الجديدة تأخذ بيانات هذا الجهاز؛ العائلة الموجودة تحل محلها */
 const same=S.linked&&S.org===m.org&&S.owner===m.id;
 if(!same){if(db.people.length||db.tx.length)await store.set('snap-قبل الربط',clone(db));shadow={};S.cursor=0;S.pk='';S.mine=null;S.mineKey='';S.org=m.org;S.owner=m.id;
  if(m.rev===0&&m.admin){db.settings.family=m.orgName;db.log.forEach(l=>l.id??=uid('g'))}else{const th=db.settings.theme;db=blank();db.items=[];db.settings.theme=th}db.users=[];undoSnap=null;IX=null}
 S.linked=true;setMe({...m,rev:0});await saveAll();location.hash='#home';render();await sync()}
async function after(){let m=await rpc('app_me');
 if(!m&&byPhone(S.email))throw Error('NOT_MEMBER');
 if(!m){/* أول دخول: ينضم بالرمز الذي كتبه عند إنشاء الحساب، وإلا تُنشأ عائلته ويصبح مديرها */
  const n=(S.meta?.name||'').trim(),name=n.length>1?n:'المدير',code=S.meta?.code;await keep();
  if(code)try{m=await rpc('app_join',{p_code:code,p_name:name})}catch(x){if(x.net)throw x;screen='org';render();throw x}
  else m=await rpc('app_create',{p_org:db.settings.family||'العائلة',p_name:name})}
 if(!m.active)throw Error('NOT_MEMBER');await attach(m)}
async function drop(){for(const k of await store.keys())if(k.startsWith('snap-')&&k!=='snap-قبل الربط')await store.del(k);await store.del('shadow');await store.del('denied');shadow={};S=null;me=null;team=null;undoSnap=null;IX=null;const th=db.settings.theme;db=blank();db.settings.theme=th;persist(true);await q;await store.del('cloud');screen='login';state='';render()}
const val=i=>(document.getElementById(i)?.value||'').trim();
const run=async f=>{const b=[...document.querySelectorAll('.gate .btn')];try{await f(()=>b.forEach(x=>x.disabled=true))}catch(x){toast(msg(x),1)}finally{b.forEach(x=>x.disabled=false)}};
const fld=(id,l,t,ac,x='')=>`<label class="f"><span>${l}</span><input id="${id}" type="${t}" autocomplete="${ac}" ${x}></label>`;
function gate(app){app.className='gate';const s=db.settings;let h;
 if(screen==='wait')h=`<p class="b">جارٍ فتح لوحة التحكم…</p><button class="btn p" data-a="cRetry">إعادة المحاولة</button><button class="btn g" data-a="cOut">خروج</button>`;
 else if(screen==='org')h=`<p class="b">لم يُقبل رمز الدعوة. اطلب الرمز الصحيح من المدير.</p>${fld('c_n','اسمك','text','name',`value="${e(S?.meta?.name||'')}"`)}<div class="card" style="padding:14px"><div class="stack">${fld('c_c','رمز الدعوة من المدير','text','off','dir="ltr"')}<button class="btn p" data-a="cJoin">انضمام للعائلة</button></div></div><div class="card" style="padding:14px"><div class="stack">${fld('c_o','اسم العائلة','text','off',`value="${e(s.family)}"`)}<p class="mut sm">${db.people.length||db.tx.length?'ستُرفع بيانات هذا الجهاز إلى العائلة الجديدة، وتكون أنت المدير.':'تكون أنت المدير، وتستورد البيانات بعدها من الإعدادات.'}</p><button class="btn" data-a="cCreate">إنشاء عائلة جديدة</button></div></div><button class="btn g" data-a="cOut">خروج</button>`;
 else h=`${screen==='signup'?fld('c_n','اسمك','text','name'):''}${screen==='signup'?fld('c_e','البريد الإلكتروني','email','email','dir="ltr"'):fld('c_e','رقم الجوال (أو البريد)','text','username','dir="ltr" inputmode="email" placeholder="0599000000"')}${fld('c_p','كلمة المرور','password',screen==='signup'?'new-password':'current-password','dir="ltr"')}${screen==='signup'?fld('c_c','رمز العائلة (اتركه فارغاً إذا كنت مديرها)','text','off','dir="ltr"'):''}<button class="btn p" data-a="${screen==='signup'?'cUp':'cIn'}">${screen==='signup'?'إنشاء الحساب':'دخول'}</button><button class="btn g" data-a="cSwap">${screen==='signup'?'عندي حساب، تسجيل الدخول':'مدير عائلة جديدة؟ إنشاء حساب'}</button>${screen==='signup'?'':'<p class="mut sm">حسابك وكلمة مرورك من المدير. إذا نسيت كلمة المرور فاطلب منه كلمة جديدة.</p>'}`;
 app.innerHTML=`<div class="card">${gateTop()}<div class="dua"><h1>${e(s.title)}</h1><p>«${e(s.dua)}»</p></div><div class="in">${h}</div></div>`}
function usersHTML(){if(!me.admin)return`<section class="card">${empty('إدارة المستخدمين للمدير فقط.')}</section>`;if(!team){loadTeam();return`<section class="card">${empty('جارٍ تحميل المستخدمين…')}</section>`}
 return inviteCard()+`<section class="card"><h2>المستخدمون والصلاحيات <span class="sp row">${S.me?.v>=5?btn('acS','إضافة مستخدم للعمل','','p s','plus'):''}${btn('cTeam','تحديث','','s')}</span></h2>${table(['الاسم','الحالة','الصلاحيات',''],team.map(u=>[`<b>${e(u.name)}</b>${u.phone?`<div class="sm mut">${N(u.phone)}</div>`:''}`,u.active?'<span class="tag g">فعّال</span>':'<span class="tag r">موقوف</span>',u.admin?'<span class="tag g">مدير، كل الصلاحيات</span>':Object.keys(PERMS).filter(k=>u.perms?.[k]).map(k=>`<span class="tag">${PERMS[k]}</span>`).join(' ')||(u.pid?'<span class="tag b">يقرأ بياناته فقط</span>':'<span class="tag o">بانتظار الصلاحيات</span>'),`<div class="row">${u.phone?ib('acR','lock',u.id,'كلمة مرور جديدة'):''}${ib('cUser','edit',u.id,'تعديل الصلاحيات')}${u.id===me.id?'':ib('cDel','del',u.id,'حذف المستخدم','d')}</div>`]))}</section>`}
let loading=false;
async function loadTeam(){if(loading)return;loading=true;try{team=await rpc('app_team')}catch(x){team=[];toast(msg(x),1)}loading=false;render()}
/* ===== حساب لكل فرد: صاحب السجل h، زوجة w:ترتيبها، ابن d:ترتيبه ===== */
const has=(pid,k)=>(team||[]).find(u=>u.pid===pid&&u.k===(k||'')&&u.active);
const people=p=>[{x:p.id+':h',n:p.name,r:headL(p),pid:p.id,k:''},...wivesOf(p).map((w,i)=>({x:p.id+':w:'+i,n:w.n||'الزوجة',r:'زوجة',pid:p.id,k:metaOf(p).wk?.[i],own:1})),...kidsOf(p).map(d=>d.pid?{x:d.pid+':h',n:d.name,r:'له سجل مستقل',pid:d.pid,k:''}:{x:p.id+':d:'+d.i,n:d.name,r:d.rel||'',pid:p.id,k:d.k,own:1})];
const invRow=(u,ln)=>{const y=(!u.own||u.k)&&has(u.pid,u.k);return'<div class="li"><div><b>'+(ln===1?who(u.pid):e(u.n))+'</b><small>'+e(u.r)+(y?.phone?' · '+N(y.phone):'')+'</small></div>'+(y?'<span class="tag g">له حساب</span>'+(y.phone?btn('acR','كلمة مرور جديدة',y.id,'s'):''):btn('acN','إنشاء حساب',u.x,'s p'))+'</div>'};
const sqlNote='<p class="note">لتفعيل الحسابات برقم الجوال، شغّل ملف schema.sql المحدّث في Supabase.</p>';
function accounts(p){if(!on||!me.admin)return'';if(!(S.me?.v>=5))return sqlNote;if(!team)loadTeam();return'<h2 style="font-size:15px;margin:14px 0 6px;font-weight:800">حسابات الدخول (قراءة فقط)</h2><div class="list">'+people(p).map(u=>invRow(u)).join('')+'</div>'}
/* الحساب التلقائي للآباء والمطلقين والأرامل وزوجات الشهداء. الأعزب ومن لا حالة له: يضيفه المدير بنفسه فقط */
const accGrp=p=>{const s=stSplit(p.notes).sts;return s==='أعزب'?'one':s||multiW(p)||wivesOf(p).length||kidsOf(p).some(isCh)?'auto':'none'};
function inviteCard(){if(!(S.me?.v>=5))return sqlNote;const l=db.people.filter(p=>p.family),G={auto:[],one:[],none:[]};l.forEach(p=>G[accGrp(p)].push(p));const left=k=>G[k].filter(p=>!has(p.id,'')),no=left('auto'),rd=ready().length,np=no.length-rd,rowsOf=x=>x.map(p=>invRow(people(p)[0],1)).join(''),
 more=(k,t,s)=>{const x=left(k);return x.length?'<h2 style="font-size:15px;margin:16px 0 4px;font-weight:800">'+t+' ('+x.length+')</h2><p class="mut sm" style="margin-bottom:6px">'+s+'</p><div class="list" style="max-height:300px;overflow:auto">'+rowsOf(x)+'</div>':''};
 return'<section class="card"><h2>حسابات أفراد العائلة <span class="sp tag">'+(G.auto.length-no.length)+' من '+G.auto.length+'</span></h2><p class="mut sm" style="margin-bottom:8px">للآباء والمطلقين والأرامل وزوجات الشهداء. يدخل كل واحد برقم جواله فيقرأ بياناته فقط.</p>'+(making?'<p class="note" id="mk">'+e(making)+'</p>':'<div class="row" style="margin-bottom:8px">'+(rd?btn('acAll','إنشاء حساب للكل ('+rd+')','','p'):'')+(made.length?btn('acL','كشف الحسابات الجديدة ('+made.length+')'):'')+'</div>')+(np?'<p class="mut sm" style="margin-bottom:8px">'+np+' بلا رقم جوال صحيح، اضغط «إنشاء حساب» بجانب الاسم لكتابة الرقم.</p>':'')+'<div class="list" style="max-height:420px;overflow:auto">'+(rowsOf(no)||empty(G.auto.length?'كلهم لهم حسابات.':l.length?'لا يوجد من تنطبق عليه الحالة بعد.':'أضف أسر العائلة أولاً.'))+'</div>'
 +more('none','الحالة غير محددة','اضغط الاسم وحدّد الحالة من «تعديل»، فيدخل ضمن «إنشاء حساب للكل» إن لم يكن أعزب.')+more('one','العزاب','لا يُنشأ لهم حساب تلقائياً. أضف من تريده بنفسك.')+'</section>'}
const phF={k:'phone',l:'رقم الجوال (يدخل به)',t:'tel',req:1,ph:'0599000000',full:1},phC=v=>/^\d{8,15}$/.test(local(v.phone))?'':'رقم الجوال غير صحيح';
let inv='';
/* إنشاء حساب للكل: من تنطبق عليه accGrp وله رقم صحيح وليس لهم حساب. الكشف في الذاكرة فقط ولا يُحفظ على الجهاز */
let made=[],failed=[],making='';
const ready=()=>db.people.filter(p=>p.family&&accGrp(p)==='auto'&&!has(p.id,'')&&!phC(p));
async function allAcc(){if(making||!me?.admin||!team)return;const l=ready();if(!l.length)return;making='جارٍ إنشاء الحسابات…';failed=[];render();
 const show=t=>{making=t;const el=document.getElementById('mk');if(el)el.textContent=t};
 try{await sync();for(const[i,p]of l.entries()){show('جارٍ الإنشاء: '+(i+1)+' من '+l.length);
  try{const r=await rpc('app_account',{p_phone:local(p.phone),p_pid:p.id,p_k:''});made.push({n:p.name,...r})}
  catch(x){if(x.message==='LINKED')continue;failed.push({n:p.name,phone:local(p.phone),why:msg(x)});if(x.net||!S?.access||[401,403].includes(x.status)){if(i+1<l.length)failed.push({n:'توقف الإنشاء',phone:'',why:'بقي '+(l.length-i-1)+'. اضغط الزر مرة أخرى لإكمالهم'});break}}}}
 finally{making='';team=null;render()}
 if(me)madeList()}
function madeList(){const row=(r,i)=>'<div class="li"><div><b>'+e(r.n)+'</b><small class="num">'+e(r.phone)+(r.pw?' · كلمة المرور: <b>'+e(r.pw)+'</b>':' · له حساب سابق، يدخل بكلمته نفسها')+'</small></div>'+(r.pw?'<a class="btn s '+(r.sent?'':'p')+'" data-acs="'+i+'" target="_blank" rel="noopener" href="'+e(waUrl(r.phone,accMsg(r.n,r)))+'">'+(r.sent?'أُرسل ✓':'إرسال واتساب')+'</a>':'')+'</div>';
 modal('حسابات العائلة ('+made.length+')',(made.length?'<p class="note">نزّل الكشف أو أرسل الحسابات الآن. اطلب من كل واحد تغيير كلمة المرور بعد أول دخول.</p><div class="list">'+made.map(row).join('')+'</div>':'')+(failed.length?'<h2 style="font-size:15px;margin:14px 0 6px;font-weight:800">لم يُنشأ لهم حساب</h2><div class="list">'+failed.map(r=>'<div class="li"><div><b>'+e(r.n)+'</b><small>'+(r.phone?N(r.phone)+' · ':'')+e(r.why)+'</small></div></div>').join('')+'</div>':'')||empty('كلهم لهم حسابات.'),made.length?btn('acX','تنزيل كشف Excel','','p'):'',{wide:1,keep:1})}
document.addEventListener('click',ev=>{const a=ev.target.closest?.('[data-acs]');if(!a)return;const r=made[+a.dataset.acs];if(r)r.sent=1;a.textContent='أُرسل ✓';a.classList.remove('p')});
const accMsg=(n,r)=>'السلام عليكم\n'+n+'، هذا حسابك في تطبيق '+(db.settings.family||'العائلة')+':\nرقم الجوال: '+r.phone+'\nكلمة المرور: '+r.pw+'\nبعد الدخول غيّر كلمة المرور من زر «كلمة المرور».';
function showAcc(n,r){inv=accMsg(n,r);
 modal('حساب '+n,'<div class="stack"><div>رقم الجوال<p class="big num" style="height:auto">'+e(r.phone)+'</p></div><div>كلمة المرور الأولى<p class="big num" style="height:auto">'+e(r.pw)+'</p></div><p class="mut sm">اطلب منه تغييرها بعد أول دخول من زر «كلمة المرور».</p></div>','<a class="btn p" target="_blank" rel="noopener" href="'+e(waUrl(r.phone,inv))+'">إرسال واتساب</a>'+btn('invCopy','نسخ الرسالة'))}
async function account(n,args){try{const r=await rpc('app_account',args);team=null;render();if(r.linked)toast('هذا الرقم له حساب، فرُبط ببياناته. يدخل بكلمة مروره نفسها');else showAcc(n,r);return r}catch(x){if(x.message==='LINKED'){team=null;render()}toast(msg(x),1)}}
async function newAcc(x){const a=x.split(':'),pid=a[0],t=a[1],i=+a[2],p=P(pid),u=p&&people(p).find(z=>z.x===x);if(!u)return;
 const go=async v=>{let k=u.k||'';const ph=local(v.phone);if(t!=='h'&&!k||t==='h'&&!p.phone){if(t!=='h')k=uid('k');mutate('تجهيز حساب '+u.n,()=>{const q=P(pid);if(t==='h')q.phone=ph;else if(t==='d')q.deps[i].k=k;else{let m=(q.deps??=[]).find(d=>d.meta);if(!m)q.deps.push(m={meta:1,birth:'',wb:[]});m.wk=Array.from({length:Math.max(i+1,m.wk?.length||0)},(_,j)=>m.wk?.[j]||'');m.wk[i]=k}})}
  await sync();return account(u.n,{p_phone:ph,p_pid:pid,p_k:k})};
 if(t==='h'&&!phC(p))return go(p);form({title:'حساب '+u.n,ok:'إنشاء الحساب',v:{phone:''},fields:[phF],check:phC,save:go})}
const permF=()=>[{k:'admin',l:'مدير، كل الصلاحيات',t:'chk',full:1},...Object.entries(PERMS).map(([k,l])=>({k:'p_'+k,l,t:'chk',if:v=>!v.admin}))],permV=v=>Object.fromEntries(Object.keys(PERMS).map(k=>[k,!!v['p_'+k]]));
/* كلمة سهلة التخمين: رقم مكرر أو متسلسل أو رقم الجوال نفسه */
const weak=p=>/^(.)\1+$/.test(p)||'01234567890123456789'.includes(p)||'98765432109876543210'.includes(p)||p===String(S?.email||'').replace(DOM,'');

if(on){Object.assign(A,{
 cSync(){state='';sync()},cSwap(){screen=screen==='login'?'signup':'login';render()},cTeam(){team=null;render()},
 cIn:()=>run(async busy=>{if(!val('c_e')||!val('c_p'))return toast('اكتب رقم الجوال وكلمة المرور',1);busy();const p=val('c_p');setSess(await grant(mail(val('c_e')),p));await after();savePw(p)}),
 cUp:()=>run(async busy=>{if(val('c_p').length<8)return toast('كلمة المرور 8 خانات على الأقل',1);if(val('c_n').length<2)return toast('اكتب اسمك',1);
  const body={email:val('c_e'),password:val('c_p'),data:{name:val('c_n'),code:val('c_c').toUpperCase()}};
  if(!body.data.code&&!await new Promise(r=>ask('عائلة جديدة','ستُنشأ عائلة جديدة تكون أنت مديرها، وتُرفع إليها أي بيانات على هذا الجهاز. إذا دعاك أحد فارجع واكتب رمز الدعوة.','نعم، أنا المدير',()=>r(true),false)))return;
  busy();const j=await http('/auth/v1/signup',body);if(!j.access_token){screen='login';render();return toast('أرسلنا رسالة تأكيد لبريدك. أكّده ثم سجّل الدخول')}setSess(j);await after()}),
 cCreate:()=>run(async busy=>{busy();await attach(await rpc('app_create',{p_org:val('c_o'),p_name:val('c_n')}))}),
 cJoin:()=>run(async busy=>{busy();await attach(await rpc('app_join',{p_code:val('c_c'),p_name:val('c_n')}))}),
 acN:x=>making?toast('انتظر حتى يكتمل إنشاء الحسابات',1):newAcc(x),acL:()=>madeList(),
 acAll(){const n=ready().length;if(n&&!making)ask('إنشاء حساب للكل','سيُنشأ حساب قراءة فقط لعدد '+n+' من الآباء والمطلقين والأرامل وزوجات الشهداء، دون العزاب. ويغيّر كل واحد كلمة مروره بعد الدخول. أبقِ التطبيق مفتوحاً حتى ينتهي.','إنشاء الحسابات',()=>allAcc(),false)},
 acX(){save(xlsx([{name:'حسابات الدخول',rows:[['الاسم','رقم الجوال','كلمة المرور الأولى'],...made.map(r=>[r.n,r.phone,r.pw||'له حساب سابق'])]}]),'حسابات_الدخول_'+tdate()+'.xlsx')},invCopy(){copy(inv,'تم نسخ الرسالة')},
 acR(id){const u=team?.find(x=>x.id===id);if(u)form({title:'إعادة كلمة مرور '+u.name,ok:'إعادة كلمة المرور',top:'<p class="note">ستتوقف كلمة المرور الحالية وترجع إلى الافتراضية. ويمكنك تغيير رقم الدخول أيضاً.</p>',v:{phone:u.phone},fields:[phF],check:phC,save:v=>account(u.name,{p_phone:local(v.phone),p_user:id})})},
 acS(){form({title:'إضافة مستخدم للعمل',wide:1,ok:'إنشاء الحساب',v:{},fields:[{k:'name',l:'الاسم',req:1,full:1},phF,...permF()],check:phC,save:async v=>{const r=await account(v.name.trim(),{p_phone:local(v.phone),p_name:v.name.trim()});if(r)try{await rpc('app_team_set',{p_user:r.id,p_name:v.name.trim(),p_admin:!!v.admin,p_active:true,p_perms:permV(v)});team=null;render()}catch(x){toast('أُنشئ الحساب، لكن لم تُحفظ صلاحياته. عدّلها من القائمة. '+msg(x),1)}}})},
 cPw(){form({title:'تغيير كلمة المرور',ok:'تغيير',v:{old:'',a:'',b:''},fields:[{k:'old',l:'كلمة المرور الحالية',t:'password',req:1,full:1},{k:'a',l:'كلمة المرور الجديدة (8 خانات أو أكثر، ويمكن أن تكون أرقاماً)',t:'password',req:1,full:1},{k:'b',l:'أعد كتابة الجديدة',t:'password',req:1,full:1}],
  check:v=>{const p=pwd(v.a.trim(),S.email);return p.length<8?'كلمة المرور الجديدة 8 خانات على الأقل':weak(p)?'كلمة المرور سهلة التخمين. اختر أرقاماً غير متسلسلة':v.a.trim()!==v.b.trim()?'الكلمتان غير متطابقتين':''},
  save:async v=>{try{if(!S.email)await refresh();setSess(await grant(S.email,v.old.trim()));await keep();const u=await http('/auth/v1/user',{password:pwd(v.a.trim(),S.email),data:{tmp:false}},S.access,'PUT');S.meta=u?.user_metadata||{...S.meta,tmp:false};await keep();render();toast('تم تغيير كلمة المرور');savePw(v.a.trim())}catch(x){if(x.code==='invalid_credentials'){A.cPw();toast('كلمة المرور الحالية غير صحيحة',1)}else toast(msg(x),1)}}})},
 cDel(id){const u=team?.find(x=>x.id===id);if(!u)return;if(!(S.me?.v>=7))return toast('شغّل ملف schema.sql المحدّث في Supabase أولاً',1);ask('حذف المستخدم','حذف حساب '+u.name+' نهائياً؟ لن يستطيع الدخول بعدها. سجله في العائلة وحركاته المالية تبقى كما هي.','حذف',async()=>{try{await rpc('app_team_del',{p_user:id});toast('تم حذف حساب '+u.name)}catch(x){toast(msg(x),1)}team=null;render()})},
 cRetry:()=>run(after),
 cOut:()=>{S=null;made=[];failed=[];inv='';store.del('cloud');screen='login';render()},
 async lock(){closeM();await sync();const n=diff().filter(x=>x.c!=='log').length;ask('تسجيل الخروج',n?`يوجد ${n} تعديل لم يُرفع بعد وسيضيع إذا خرجت الآن! هل أنت متأكد من تسجيل الخروج؟`:'هل أنت متأكد من تسجيل الخروج؟','خروج',async()=>{const t=S?.access;quit=true;CR()?.preventSilentAccess?.().catch(()=>{});http('/auth/v1/logout?scope=local',{},t).catch(()=>{});await drop()})},
 cUser(id){const u=team.find(x=>x.id===id);form({title:'صلاحيات '+u.name,wide:1,v:{name:u.name,admin:u.admin,active:u.active,...Object.fromEntries(Object.keys(PERMS).map(k=>['p_'+k,!!u.perms?.[k]]))},fields:[{k:'name',l:'الاسم',req:1,full:1},{k:'active',l:'الحساب فعّال',t:'chk',full:1},...permF()],
  save:async v=>{try{await rpc('app_team_set',{p_user:id,p_name:v.name,p_admin:!!v.admin,p_active:!!v.active,p_perms:permV(v)});toast('تم حفظ الصلاحيات');team=null;render();sync()}catch(x){toast(msg(x),1)}}})}
 });
 addEventListener('online',()=>sync());document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});setInterval(()=>{if(!document.hidden)sync()},20000)}

return{on,old,autoIn,accounts,msg:x=>msg(x),proof:async q=>{await rpc('app_proof',{p:q});sync()},tmp:()=>!!S?.meta?.tmp,mine:()=>S?.mine,
 /* بلا أي صلاحية من المدير: شاشة «بياناتي» فقط */
 viewer:()=>on&&!!me&&!me.admin&&!Object.values(me.perms).some(Boolean),ver:()=>S?.me?.v||0,gate,chip,usersHTML,accGrp,sync,
 async boot(){if(!on)return;S=await store.get('cloud');shadow=await store.get('shadow')||{};if(S?.linked&&S.access&&S.me){setMe(S.me);setTimeout(sync,50)}else if(S?.access&&!S.linked){screen='wait';setTimeout(()=>run(after),50)}else setTimeout(autoIn,200)},
 dirty(){if(!on||!me)return;clearTimeout(timer);timer=setTimeout(sync,400)},
 /* ينتظر رقم السند من الخادم لثوانٍ قليلة ثم يكمل بدونه */
 settled:()=>Promise.race([sync(),new Promise(r=>setTimeout(r,4000))])}
})();
