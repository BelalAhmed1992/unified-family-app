// أجهزة وهمية تشغّل كود التطبيق نفسه مقابل قاعدة البيانات نفسها، ببيانات وهمية
import vm from 'node:vm';import fs from 'node:fs';import path from 'node:path';import {backend,root} from './mock-server.mjs';
const B=await backend();let fails=0;const ok=(n,c,x='')=>{if(!c)fails++;console.log((c?'PASS ':'FAIL ')+n,c?'':x)};
const html=fs.readFileSync(path.join(root,'www/index.html'),'utf8'),i=html.indexOf('<script>window.HOSTED'),main=html.slice(i+8,html.indexOf('</script>',i)),cloud=fs.readFileSync(path.join(root,'www/cloud.js'),'utf8');
async function device(disk={},cloudOn=true){
 const el=()=>({style:{},dataset:{},classList:{toggle(){}},addEventListener(){},append(){},remove(){},click(){},focus(){},contains:()=>false,querySelector:()=>el(),querySelectorAll:()=>[],setAttribute(){}});
 const D={online:true,loseReply:false,vals:{},disk};
 const dcl=[];const c={document:{...el(),readyState:'loading',addEventListener:(n,f)=>{if(n==='DOMContentLoaded')dcl.push(f)},documentElement:el(),body:el(),head:el(),activeElement:el(),createElement:el,getElementById:k=>k in D.vals?{value:D.vals[k]}:null},console:{log:console.log,error(){}},location:{hash:'#home',protocol:'file:'},navigator:{},addEventListener(){},scrollTo(){},scrollY:0,
  setTimeout:(f,t)=>{const x=setTimeout(f,t);x.unref?.();return x},clearTimeout,setInterval:()=>0,AbortController,
  localStorage:new Proxy(disk,{get:(o,k)=>k==='getItem'?x=>o[x]??null:k==='setItem'?(x,v)=>{o[x]=v}:k==='removeItem'?x=>{delete o[x]}:o[k]}),
  TextEncoder,TextDecoder,Blob,URL,Response,FileReader:class{},CLOUD:cloudOn?{url:'http://x',key:'k'}:{},
  fetch:async(u,o)=>{if(!D.online)throw new TypeError('offline');const[s,j]=await B.call(u,JSON.parse(o.body),o.headers.Authorization);if(D.loseReply&&u.includes('app_push')){D.loseReply=false;throw new TypeError('lost')}return{ok:s<300,status:s,text:async()=>j==null?'':JSON.stringify(j)}}};
 c.window=c;vm.createContext(c);vm.runInContext(main,c);vm.runInContext(cloud,c);c.document.readyState='interactive';dcl.forEach(f=>f());D.run=s=>vm.runInContext(s,c);
 D.do=async(s)=>{D.run(s);await D.sync()};D.sync=async()=>{await D.run('Cloud.sync()');await D.run('Cloud.sync()')};
 D.act=async(a,v={})=>{D.vals=v;await D.run(`A.${a}()`);await D.sync()};
 D.run('ask=(a,b,c,f)=>f()');D.log=D.run('(()=>{const L=[];const o=toast;toast=(m,x)=>{L.push(m)};return L})()');
 await new Promise(r=>setTimeout(r,120));return D}
const acc=(n)=>({c_e:n+'@example.test',c_p:'test-pass-1'});

// 1. المدير: جهاز فيه بيانات قديمة ينشئ عائلة فتُرفع
const a=await device();
a.run(`getPerson('شخص أول',{phone:'0590000001',nid:'111111111',family:true});db.tx.push({id:'t_old',date:'2026-01-01',time:'',dir:'in',amt:10,cur:'ILS',acc:'cash',book:'fund',cat:'receipt',pid:db.people[0].id,note:'',st:'ok',no:7})`);
await a.act('cUp',{...acc('admin'),c_n:'المدير',c_c:''});
ok('المدير يصل للوحة التحكم مباشرة',a.run('me?.admin===true&&me.name')==='المدير'&&a.run('location.hash')==='#home');
ok('رفع بيانات الجهاز الأول',a.run('db.people.length')===1&&(await B.pg.query(`select count(*)::int n from app_records where coll='people'`)).rows[0].n===1,JSON.stringify([...a.log]));
ok('رقم السند القديم لم يتغير',a.run(`db.tx[0].no`)===7);
const code=a.run(`JSON.stringify(1)`)&&(await B.pg.query('select code from app_orgs')).rows[0].code;

// 2. عضو جديد لا يرى شيئاً ثم يأخذ صلاحية البسطة
const b=await device();await b.act('cUp',{...acc('seller'),c_n:'البائع',c_c:code.toLowerCase()});
ok('المدعو ينضم تلقائياً لنفس العائلة',b.run('me?.name')==='البائع'&&(await B.pg.query('select count(*)::int n from app_orgs')).rows[0].n===1);
const w=await device();await w.act('cUp',{...acc('wrong'),c_n:'غريب',c_c:'BADCODE'});ok('رمز خاطئ لا ينشئ عائلة',w.run('me')===null&&(await B.pg.query('select count(*)::int n from app_orgs')).rows[0].n===1);
await w.act('cJoin',{c_c:code,c_n:'غريب'});ok('تصحيح الرمز يكمل الانضمام',w.run('me?.name')==='غريب');
const o=await device();await o.act('cUp',{...acc('early'),c_n:'x1',c_c:''});const od=o.disk,ck='haj_hasan_unified_v1cloud',cs=JSON.parse(od[ck]);await B.pg.query('delete from app_orgs where id=$1',[cs.org]);od[ck]=JSON.stringify({access:cs.access,refresh:cs.refresh,exp:cs.exp,uid:cs.uid});
const o2=await device(od);await new Promise(r=>setTimeout(r,300));ok('حساب عالق بالشاشة القديمة يفتح اللوحة تلقائياً',o2.run('me?.admin')===true);await B.pg.query('delete from app_orgs where id<>$1',[JSON.parse(a.disk[ck]).org]);
ok('المنضم بلا صلاحيات لا يرى أشخاصاً ولا حركات',b.run('me&&db.people.length+db.tx.length')===0,JSON.stringify([...b.log]));
const uid=B.users.get('seller@example.test').id,tokA=()=>JSON.parse(a.disk['haj_hasan_unified_v1cloud']).access,tokB=()=>JSON.parse(b.disk['haj_hasan_unified_v1cloud']).access;
const rpc=(t,f,x)=>B.call('/rest/v1/rpc/'+f,x,t?'Bearer '+t:'');
const perms=async(p,active=true)=>rpc(tokA(),'app_team_set',{p_user:uid,p_name:'البائع',p_admin:false,p_active:active,p_perms:p});
await perms({stall:true});await b.sync();
ok('بعد الصلاحية يرى الاسم دون الهوية',b.run('db.people.length')===1&&b.run('db.people[0].nid')===undefined);
ok('البائع لا يرى حركة الصندوق',b.run('db.tx.length')===0);

// 3. مزامنة بالاتجاهين وبدون إنترنت
a.online=b.online=false;
await a.do(`mutate('x',()=>{addTx({dir:'in',cat:'sale',amt:20,book:'stall',ref:'s1'});db.sales.push({id:'s1',date:today(),time:'10:00',cat:'c',amt:20,note:'',pay:'cash',pid:null})})`);
await b.do(`mutate('x',()=>{const p=db.people[0].id;db.charges.push({id:'c1',book:'stall',pid:p,date:today(),amt:35,note:'دين'});addTx({dir:'in',cat:'receipt',amt:5,book:'stall',pid:p,id:'r1'})})`);
ok('السند يبقى مؤقتاً بدون إنترنت',b.run(`db.tx.at(-1).no`)==='مؤقت');
a.online=b.online=true;await a.sync();await b.sync();await a.sync();
const sum=`JSON.stringify([cashOf({book:'stall'}),bookDue('stall')])`;
ok('الجهازان متطابقان بعد عودة الإنترنت',a.run(sum)===b.run(sum)&&a.run(sum)==='[{"ILS":25},{"ILS":30}]',a.run(sum)+b.run(sum));
ok('الخادم أعطى رقم السند التالي',a.run(`db.tx.find(t=>t.id==='r1').no`)===8&&b.run(`db.tx.find(t=>t.id==='r1').no`)===8);

// 4. تعديل نفس الشخص من جهازين: حقلان مختلفان يبقيان، والبائع لا يمسح الهوية
const s2=await device();await s2.act('cIn',acc('admin'));
ok('جهاز ثانٍ لنفس الحساب ينزّل كل شيء',s2.run('db.people.length')===1&&s2.run('db.tx.length')===3&&s2.run('db.people[0].nid')==='111111111');
a.online=s2.online=false;
await a.do(`mutate('x',()=>{db.people[0].address='عنوان جديد'})`);await s2.do(`mutate('x',()=>{db.people[0].members=9})`);await b.do(`mutate('x',()=>{db.people[0].phone='0590000099';db.people[0].nid=''})`);
a.online=s2.online=true;await a.sync();await s2.sync();await a.sync();
const pj=`(p=>[p.address,p.members,p.phone,p.nid].join('|'))(db.people[0])`;
ok('دمج التعديلات المتزامنة',a.run(pj)==='عنوان جديد|9|0590000099|111111111'&&a.run(pj)===s2.run(pj),a.run(pj)+' / '+s2.run(pj));

// 5. ضياع رد الخادم لا يكرر الحركة
a.loseReply=true;await a.do(`mutate('x',()=>addTx({dir:'out',cat:'expense',amt:3,book:'stall',id:'lost1'}))`);await a.sync();
ok('لا تكرار عند انقطاع الرد',(await B.pg.query(`select count(*)::int n from app_records where id='lost1'`)).rows[0].n===1&&a.run(`db.tx.filter(t=>t.id==='lost1').length`)===1);

// 6. الخادم يفرض الصلاحيات
await b.sync();await a.do(`mutate('x',()=>addTx({dir:'in',cat:'receipt',amt:77,book:'stall',id:'big',pid:db.people[0].id}))`);await b.sync();
await b.do(`mutate('x',()=>{db.tx.find(t=>t.id==='big').amt=1})`);await b.sync();await a.sync();
ok('البائع لا يستطيع تعديل حركة غيره',a.run(`db.tx.find(t=>t.id==='big').amt`)===77&&b.run(`db.tx.find(t=>t.id==='big').amt`)===77);
let r=await rpc(tokB(),'app_push',{p:[{c:'tx',id:'hack',base:0,d:{id:'hack',date:'2026-01-01',amt:5,book:'fund'}},{c:'people',id:'x"><img',base:0,d:{name:'x'}}]});
ok('رفض الكتابة خارج الصلاحية والمعرفات الخبيثة',r[1].every(x=>x.s==='denied'),JSON.stringify(r));
r=await rpc('','app_pull',{p_since:0});ok('الزائر بدون دخول مرفوض',r[0]===400&&/permission denied/.test(r[1].message),JSON.stringify(r));
r=await rpc(tokB(),'app_team',{});ok('غير المدير لا يدير المستخدمين',/NOT_ADMIN/.test(r[1].message));
const direct=await B.pg.transaction(async t=>{await t.exec('set local role authenticated');return t.query('select * from public.app_records')}).then(()=>false,()=>true);ok('الجداول مغلقة للوصول المباشر',direct);

// 7. حذف شخص بينما جهاز آخر يسجل عليه حركة
await a.do(`mutate('x',()=>getPerson('شخص ثان'))`);await b.sync();b.online=false;
await b.do(`mutate('x',()=>db.charges.push({id:'c2',book:'stall',pid:db.people.find(p=>p.name==='شخص ثان').id,date:today(),amt:4,note:'د'}))`);
await a.do(`mutate('x',()=>{db.people=db.people.filter(p=>p.name!=='شخص ثان')})`);b.online=true;await b.sync();await a.sync();
ok('الشخص يرجع ولا يختفي دينه',a.run(`db.people.some(p=>p.name==='شخص ثان')`)&&a.run(`bookDue('stall').ILS`)===b.run(`bookDue('stall').ILS`));

// 8. إعادة تشغيل التطبيق، وتراجع، ثم إيقاف العضو
await a.do(`mutate('x',()=>addTx({dir:'out',cat:'expense',amt:2,book:'stall',id:'u1'}))`);await a.do(`undo()`);await b.sync();
ok('التراجع يصل لكل الأجهزة',!b.run(`db.tx.some(t=>t.id==='u1')`)&&!a.run(`db.tx.some(t=>t.id==='u1')`));
a.online=false;await a.do(`mutate('x',()=>addTx({dir:'out',cat:'expense',amt:6,book:'stall',id:'off1'}))`);await a.run('q');await new Promise(r=>setTimeout(r,50));
const a2=await device(a.disk);await a2.sync();await b.sync();
ok('تعديل بدون إنترنت ينجو من إغلاق التطبيق',b.run(`db.tx.some(t=>t.id==='off1')`));
await perms({fund:true});await b.sync();ok('سحب صلاحية يمسح بياناتها من الجهاز',b.run(`db.tx.every(t=>t.book==='fund')&&db.tx.length`)===1,b.run('JSON.stringify(db.tx.map(t=>t.book))'));
await perms({},false);await b.sync();ok('إيقاف العضو يمسح نسخته',b.run('me===null&&db.people.length')===0);
r=await rpc(tokA(),'app_team_set',{p_user:B.users.get('admin@example.test').id,p_name:'المدير',p_admin:false,p_active:true,p_perms:{}});ok('لا يمكن إزالة آخر مدير',/LAST_ADMIN/.test(r[1]?.message||''));

// 9. الأخطاء التي أُصلحت، بوضع الجهاز الواحد
const l=await device({},false);
l.run(`me={id:'u',name:'t',admin:true};db.users=[me]`);
l.run(`IMP.family([{name:'اسم مكرر',nationalId:'111111111'},{name:'اسم مكرر',nationalId:'222222222'}])`);ok('استيراد شخصين بنفس الاسم',l.run('db.people.length')===2);
l.run(`db.tx=[];addTx({dir:'in',cat:'receipt',amt:123,acc:'bank',book:'fund',pid:db.people[0].id});ui.rp='month'`);ok('المعلق لا يدخل بالتقرير',!l.run('V.reports()').includes('123 ₪'));ok('ترقيم محلي',l.run('db.tx[0].no')===1);
l.run(`Object.assign(ui,{cart:[],amt:'50',pay:'jawwal',cat:'c'});A.saleSave();form=o=>o.save({pid:db.people[0].id});A.noT(db.tx.at(-1).id)`);ok('الحوالة التي لم تصل تصبح ديناً',l.run(`bookDue('stall').ILS`)===50&&l.run('db.sales[0].pay')==='debt');
l.run(`globalThis.F=null;form=o=>{F=o};A.pay('')`);ok('القبض السريع له نشاط محدد',l.run('F.v.book')==='stall');
await l.run(`save=async()=>false;ask=(a,b,c,f)=>f();A.wipe()`);await new Promise(r=>setTimeout(r,50));ok('لا مسح إذا فشلت النسخة الاحتياطية',l.run('db.people.length')===2);
// 10. بضاعة البسطة: كرتونتان 10 كغم بـ100، والبيع 15 للكيلو
const near=(x,y)=>Math.abs(x-y)<.011;
const setup="globalThis.F=null;form=o=>{F=o};db.items=[{id:'k',cat:'c',name:'جبنة',unit:'kg',price:15},{id:'h',cat:'c',name:'علبة',price:5}];db.buys=[];db.sales=[];db.tx=[];db.charges=[];Object.assign(ui,{cart:[],amt:undefined,pay:'cash',cat:'c',kp:''})";
l.run(setup);l.run("A.buy('k');F.save({how:'box',nb:2,per:10,cb:100,sell:15,pay:'part',paid:150,acc:'cash',date:today(),pid:'new:تاجر'})");
ok('الشراء: المدفوع من الخزينة والباقي دين علينا',l.run("cashOf({book:'stall'}).ILS")===-150&&l.run("bookDue('stall','them').ILS")===50);
l.run("A.cart('k');globalThis.X={price:15,amt:'10',w:'',q:''};Object.assign(X,F.change('amt',X))");ok('بـ10 شيكل = 667 غرام',l.run('X.w')===667);
l.run("F.save({price:15,amt:10,w:667});A.cart('k');X={price:15,q:'w250'};Object.assign(X,F.change('q',X))");ok('الوقية = 3.75 شيكل',l.run('X.amt')===3.75);ok('السعر يُعدّل من الصنف فقط',l.run("!F.fields.some(f=>f.k==='price')"));
l.run("F.save({price:12,amt:3,w:250});A.saleSave()");
ok('الباقي والمباع والربح',near(l.run("stockOf('k').left"),19.083)&&near(l.run("stockOf('k').sq"),.917)&&near(l.run("stockOf('k').profit"),13-9.17),l.run("JSON.stringify(stockOf('k'))"));
l.run("db.sales[0].amt=6.5");ok('الخصم على البيعة ينقص الربح',near(l.run("stockOf('k').profit"),6.5-9.17));l.run("db.sales[0].amt=13");
l.run("A.buy('k');F.save({how:'box',nb:1,per:10,cb:200,sell:25,pay:'all',acc:'cash',date:'2099-01-01'})");ok('شراء أغلى يغيّر المتوسط ولا يغيّر ربح القديم',near(l.run("stockOf('k').avg"),(19.083*10+200)/29.083)&&near(l.run("stockOf('k').profit"),3.83));
l.run("db.buys.pop();db.tx.pop();A.left('k');F.save({real:18.083,note:'تالف'})");ok('التالف يُخصم من الربح',l.run("stockOf('k').left")===18.083&&near(l.run("stockOf('k').profit"),3.83-10));
l.run("A.cart('h');A.cart('h');A.saleSave()");ok('صنف بلا شراء لا يُحسب ربحاً وهمياً',l.run("stockOf('h').profit")===null&&l.run('stock().unknown')===10);
l.run("ask=(a,b,c,f)=>f();db.items.push({id:'z',cat:'c',name:'z',price:1});A.itemDel('z');A.itemDel('k')");ok('صنف بلا حركات يُحذف، وصنف عليه حركات يُخفى وتبقى أرباحه',l.run("db.items.map(i=>i.id+(i.off?'*':'')).join()")==='k*,h'&&near(l.run("stockOf('k').profit"),3.83-10)&&l.run("stockView().includes('data-a=\"itemDel\"')"));
l.run("ask=(a,b,c,f)=>f();A.buyDel(db.buys[0].id)");ok('حذف الشراء يعيد الخزينة والدين',l.run("db.tx.some(t=>t.cat==='purchase')")===false&&l.run("JSON.stringify(bookDue('stall','them'))")==='{}');
for(const t of['pos','stock','log','debts'])try{l.run("ui.stall='"+t+"';V.stall()")}catch(x){ok('عرض البسطة '+t,false,x.message)}l.run('V.reports()');
l.run("globalThis.IT=JSON.stringify(db.items);A.item('');globalThis.O=F.fields.find(f=>f.k==='cat').o.map(o=>o[0]).join();F.save({name:'لوز',unit:'kg',cat:'+',newCat:' مكسرات ',price:40,min:0});F=null;A.item('');F.save({name:'كاجو',unit:'kg',cat:'+',newCat:'مكسّرات',price:50,min:0})");ok('القسم يُختار من المسجل ولا يتكرر',l.run('O').endsWith(',+')&&l.run("db.items.slice(-2).every(i=>i.cat==='مكسرات'&&!('newCat' in i))"));l.run('db.items=JSON.parse(IT)');
l.run(setup);l.run("db.items[1].cost=3;const sell=p=>{A.cart('h');A.cart('h');ui.pay=p;A.saleSave()};sell('cash')");
ok('الكاش يُحسب مباشرة بسعر الشراء من الصنف',l.run('profitOf(today(),today()).net')===4&&l.run("cashOf({book:'stall'}).ILS")===10);
l.run("sell('bank')");const z=()=>l.run("JSON.stringify([profitOf(today(),today()).net,profitOf(today(),today()).sales,cashOf({book:'stall'}).ILS,profitOf(today(),today()).wait])");
ok('غير الكاش لا يُحسب قبل التأكيد',z()==='[4,10,10,10]',z());ok('شاشة التأكيد فيها زر وصلت',l.run("ui.stall='pend';V.stall().includes('data-a=\"okT\"')")&&l.run("ui.stall='log';ui.sd='';V.stall().includes('data-a=\"okT\"')"));
l.run("me.admin=false;me.perms={stall:true}");ok('البائع لا يؤكد',l.run("ui.stall='pend';!V.stall().includes('data-a=\"okT\"')")&&(l.run("A.okT(db.tx.at(-1).id)"),l.run('db.tx.at(-1).st')==='pending'));l.run('me.admin=true');
l.run("A.okT(db.tx.at(-1).id)");ok('بعد «وصلت» يدخل بكل الحسابات',z()==='[8,20,20,0]',z());
l.run("A.left('h');F.save({real:7})");ok('أول جرد رصيد افتتاحي وليس ربحاً',l.run("stockOf('h').left")===7&&l.run('profitOf(today(),today()).net')===8);
l.run("A.cart('h');Object.assign(ui,{pay:'debt',cust:db.people[0].id,part:'2',partAcc:'bank'});A.saleSave()");ok('دفعة الدين بالمحفظة لا تنقصه قبل التأكيد',l.run("bookDue('stall').ILS")===5);l.run("A.okT(db.tx.at(-1).id)");ok('وتنقصه بعد التأكيد',l.run("bookDue('stall').ILS")===3);
l.run(setup);l.run("globalThis.last=()=>{const b=db.buys.at(-1);return JSON.stringify([b.qty,b.amt,stockOf(b.item).avg,stockOf(b.item).left])};globalThis.BP={pay:'all',acc:'cash',date:today()};A.buy('k');globalThis.vis=h=>F.fields.filter(f=>f.req&&f.if&&f.if({how:h,pay:'all'})).map(f=>f.k).join();globalThis.V1=[vis('kg'),vis('pc'),vis('box')].join('|');F.check({...BP,how:'kg',nk:'7.125',ck:'8'});F.save({...BP,how:'kg',nk:7.13,ck:8})");
ok('الشراء بالكيلو بدون كراتين',l.run('V1')==='nk,ck|np,cp,got|nb,cb,per'&&l.run('last()')==='[7.125,57,8,7.125]',l.run('V1+last()'));
l.run("A.buy('h');F.save({...BP,how:'pc',np:30,cp:2})");ok('الشراء بالعدد والبيع بالحبة',l.run('last()')==='[30,60,2,30]',l.run('last()'));
l.run("db.buys=[];A.buy('k');F.save({...BP,how:'pc',np:4,cp:25,got:10})");ok('الشراء بالعدد والبيع بالكيلو',l.run('last()')==='[10,100,10,10]',l.run('last()'));
l.run("A.buy('h');F.save({...BP,how:'kg',nk:5,ck:12,got:20})");ok('الشراء بالكيلو والبيع بالحبة',l.run('last()')==='[20,60,3,20]',l.run('last()'));l.run("ui.stall='stock';V.stall()");
// 11. الكاشير: فاتورة، دفع جزئي، خصم، مصاريف، صافي ربح، جرد كامل، تصفير
l.run(setup+";docModal=d=>{globalThis.D=d}");l.run("A.buy('h');F.save({how:'box',nb:1,per:10,cb:20,sell:5,pay:'all',acc:'cash',date:today()})");
l.run("A.cart('h');A.cart('h');A.cart('h');A.cart('h');ui.amt='18';A.saleSave('inv')");
ok('الفاتورة: رقم وخصم ومجموع',/^\d{6}-[A-Z]{3}-\d+$/.test(l.run('db.sales[0].no'))&&l.run("D.rows.at(-1).join()")==='خصم,,,-2 ₪'&&l.run('D.total[1]')==='18 ₪',l.run('JSON.stringify(D)'));
l.run("A.cart('h');A.cart('h');Object.assign(ui,{pay:'debt',cust:'new:زبون',custT:'زبون',part:'4'});A.saleSave('inv')");
ok('دفع جزئي: الباقي دين والمدفوع بالخزينة',l.run("bookDue('stall').ILS")===6&&l.run("cashOf({book:'stall'}).ILS")===2&&l.run('new Set(db.sales.map(s=>s.no)).size')===2);
l.run("ui.part='99';ui.pay='debt';ui.cust=db.people.at(-1).id;ui.amt='5';A.saleSave()");ok('رفض دفعة أكبر من الفاتورة',l.run('db.sales.length')===2);
l.run("A.stallExp();F.save({amt:3,kind:'مواصلات ونقل',acc:'cash',date:today()});addTx({dir:'out',cat:'withdraw',book:'stall',amt:50})");
ok('صافي الربح: 28 مبيعات - 12 تكلفة - 3 مصاريف، والسحب لا يُحسب',l.run('profitOf(today(),today()).net')===13,l.run('JSON.stringify(profitOf(today(),today()))'));
l.run("A.countAll();F.check({r_h:'3',r_k:''});F.save({})");ok('الجرد الكامل يعدّل المكتوب فقط',l.run("stockOf('h').left")===3&&l.run("stockOf('k').ev.length")===0&&l.run('profitOf(today(),today()).net')===11);
l.run("A.saleDel(db.sales[1].id)");ok('حذف الفاتورة يحذف دينها ودفعتها',l.run("JSON.stringify(bookDue('stall'))")==='{}'&&l.run("db.tx.some(t=>t.cat==='receipt')")===false);
for(const t of['pos','stock','log','debts','exp','pl'])try{l.run("ui.stall='"+t+"';V.stall()")}catch(x){ok('عرض الكاشير '+t,false,x.message)}
l.run("db.tx.push({id:'keep',date:today(),dir:'in',amt:9,cur:'ILS',acc:'cash',book:'fund',cat:'income',st:'ok'});save=async()=>false;A.stallReset();F.save({delItems:true})");await new Promise(r=>setTimeout(r,50));ok('لا تصفير بلا نسخة احتياطية',l.run('db.items.length')===2);
l.run("save=async()=>true;A.stallReset();F.save({delItems:true})");await new Promise(r=>setTimeout(r,80));ok('التصفير يمسح البسطة فقط',l.run('db.items.length+db.sales.length+db.buys.length')===0&&l.run('db.tx.map(t=>t.id).join()')==='keep'&&l.run("V.stall().includes('أضف أول صنف')||(ui.stall='pos',V.stall().includes('أضف أول صنف'))"));
a2.run(setup.replace(/db\.sales=.*?charges=\[\];/,''));await a2.do("A.buy('k');F.save({how:'box',nb:1,per:10,cb:100,sell:15,pay:'all',acc:'cash',date:today()})");await s2.sync();
ok('المشتريات تصل للجهاز الثاني',s2.run("stock().l.find(m=>m.i.id==='k')?.left")===10);
await B.pg.exec("create or replace function public.app_me() returns jsonb language sql stable security definer set search_path='' as $$ select jsonb_build_object('id',m.user_id,'name',m.name,'admin',m.admin,'active',m.active,'perms',m.perms,'org',o.id,'orgName',o.name,'rev',o.rev,'code',o.code) from public.app_members m join public.app_orgs o on o.id=m.org_id where m.user_id=auth.uid() $$");
await a2.sync();await a2.do("A.buy('k');F.save({how:'box',nb:1,per:5,cb:50,sell:15,pay:'all',acc:'cash',date:today()})");ok('قاعدة غير محدّثة: الشراء يبقى على الجهاز مع تنبيه',a2.run("stockOf('k').left")===15&&a2.run("stockView().includes('schema.sql')"));
await B.pg.exec(fs.readFileSync(path.join(root,'supabase/schema.sql'),'utf8'));await a2.sync();await s2.sync();ok('بعد تحديث القاعدة يُرفع تلقائياً',s2.run("stockOf('k').left")===15);
// فواتير المشتريات والمصاريف
l.run(setup);l.run("me.admin=true;ui.stall='buys';V.stall();A.pinvL('k');F.check({how:'kg',nk:'2.125',ck:'8'});F.save({how:'kg',nk:2.13,ck:8});A.pinvL('h');F.check({how:'box',nb:'2',per:'12',cb:'24'});F.save({how:'box',nb:2,per:12,cb:24});globalThis.IM='data:image/jpeg;base64,AAAA';A.pinvS();globalThis.PV={pay:'part',paid:15,acc:'cash',pid:'new:تاجر جديد',date:today(),ino:' 778 ',img:IM};globalThis.E1=F.check({...PV,paid:'65'});F.save(PV)");
const Q=x=>l.run('JSON.stringify('+x+')');
ok('فاتورة مشتريات: صنفان ودفعة ودين واحد',Q("[db.buys.length,db.tx.length,db.charges.length,stockOf('k').left,stockOf('h').left,cashOf({book:'stall'}).ILS,bookDue('stall','them').ILS,ui.pinv.length]")==='[2,1,1,2.125,24,-15,50,0]'&&l.run('E1').includes('أقل من المجموع'),Q('[db.buys,db.tx,db.charges]'));
ok('الفاتورة: الرقم على كل الأسطر والصورة مرة واحدة',Q("[buyGroups().length,db.buys.map(b=>b.ino),db.buys.filter(b=>b.img).length]")==='[1,["778","778"],1]');
l.run("addTx({dir:'out',cat:'payout',book:'stall',pid:db.buys[0].pid,amt:20});IX=null");ok('السداد للتاجر ينقص باقي الفاتورة',Q('[buyGroups()[0].paid,buyGroups()[0].rem]')==='[35,30]',Q('buyGroups()'));
l.run("ui.kp='';globalThis.H=V.stall();docModal=d=>{globalThis.DD=d};A.buyDoc(buyGroups()[0].k)");ok('عرض الفاتورة وصورتها',l.run("H.includes('778')&&H.includes('صورة الفاتورة')&&DD.rows.length===2&&DD.total[1]===f1(65)"));
l.run("A.buy('k');globalThis.E2=F.check({how:'kg',nk:1,ck:1,pay:'all',pid:db.buys[0].pid,ino:'778'});globalThis.E3=F.check({how:'kg',nk:1,ck:1,pay:'all',pid:db.buys[0].pid,ino:''})");ok('رقم فاتورة مكرر لنفس التاجر مرفوض، والرقم اختياري',l.run('E2').includes('مسجلة سابقاً')&&l.run('E3')==='');
l.run("A.docF('buys:'+buyGroups()[0].k);F.save({ino:'779',img:IM+'BB'})");ok('إضافة رقم أو صورة لاحقاً',Q("[db.buys.map(b=>b.ino),db.buys.map(b=>b.img||0)]")==='[["779","779"],["data:image/jpeg;base64,AAAABB",0]]',Q('db.buys'));
l.run("A.delC?.(db.charges[0].id);A.buyDel(buyGroups()[0].k)");ok('حذف الفاتورة يحذف كل أصنافها ودفعتها ودينها',Q("[db.buys.length,db.charges.length,db.tx.filter(t=>t.cat==='purchase').length]")==='[0,0,0]');
l.run("A.stallExp();F.save({amt:9,kind:'صيانة',acc:'cash',date:today(),ino:'55',img:IM});A.stallExp();F.save({amt:1,kind:'صيانة',acc:'cash',date:today(),ino:'',img:undefined});cashForm('expense','fund');globalThis.C1=F.fields.filter(f=>f.k==='ino')[0].if({cat:'aid'});F.save({cat:'expense',amt:4,cur:'ILS',book:'fund',acc:'cash',date:today(),note:'ق',ino:'56'})");
ok('المصروف: الفاتورة اختيارية لكل الأنشطة',Q("[db.tx.filter(t=>t.cat==='expense').map(t=>[t.amt,t.ino||0,t.img?1:0]),C1]")==='[[[9,"55",1],[1,0,0],[4,"56",0]],false]'&&l.run("ui.stall='exp';V.stall().includes('صورة الفاتورة')"),Q('db.tx'));
// حالة الأسرة والزوجات
l.run("db.people=[];IX=null;personForm();globalThis.S1=F.fields.find(f=>f.k==='sts').o.map(o=>o[0]).join();globalThis.fl=(f,k)=>f.if({...F.v,...k});globalThis.S3=[{sts:'أعزب'},{sts:'متزوج',wn:'1'},{sts:'متزوج',wn:'3'}].map(k=>F.fields.filter(f=>/^wn\\d/.test(f.k)&&fl(f,k)).length).join();globalThis.B0={...F.v,name:'رجل وهمي',members:9,sts:'متزوج',wn:'2',wn1:'زوجة أولى',wd1:'111111111',wn2:'زوجة ثانية',notes:' ملاحظة '};globalThis.C2=[F.check({...B0,wn2:''}),F.check({...B0,wd2:'12'}),F.check({...B0,wd2:'111111111'}),F.check(B0)];F.save(B0);personForm(db.people[0])");
const Z=x=>l.run('JSON.stringify('+x+')');
ok('الحالات الخمس وعدد خانات الزوجات',l.run('S1')==='أعزب,متزوج,مطلق,أرملة,زوجة شهيد'&&l.run('S3')==='0,1,3',l.run('S1+S3'));
ok('أكثر من زوجة تُحفظ وتُفتح للتعديل',Z("[db.people[0].wife,db.people[0].wifeId,db.people[0].notes,F.v.wn,F.v.wn2,F.v.wd1,F.v.wd2]")==='["زوجة أولى، زوجة ثانية","111111111، —","متزوج - ملاحظة","2","زوجة ثانية","111111111",""]',Z('db.people'));
ok('فحص بيانات الزوجات',l.run("C2[0].includes('اسم الزوجة 2')&&C2[1].includes('9 أرقام')&&C2[2].includes('مكرر')&&!C2[3]"),Z('C2'));
l.run("F.save({...F.v,wn:'1'})");ok('زوجة واحدة تُحفظ كما كانت سابقاً',Z("[db.people[0].wife,db.people[0].wifeId]")==='["زوجة أولى","111111111"]');
ok('الملاحظات والحالات القديمة لا تضيع',Z("['مطلقة','متعدد الزوجات','مطلق/ة','أرملة، لديها أيتام','زوجة شهيد',''].map(n=>Object.values(stSplit(n)))")==='[["مطلقة",""],["متعدد الزوجات",""],["","مطلق/ة"],["أرملة","لديها أيتام"],["زوجة شهيد",""],["",""]]');
l.run("db.people=[{id:'p1',name:'أ',family:true,region:'غزة',wife:'س، ص',wifeId:'—، 222222222',notes:'متزوج'},{id:'p2',name:'ب',family:true,region:'غزة',notes:'متعدد الزوجات'},{id:'p3',name:'ج',family:true,region:'غزة',notes:'متزوج',wife:'ع'},{id:'p4',name:'د',family:true,region:'غزة',notes:'زوجة شهيد'}];IX=null;globalThis.vf=x=>{ui.fs=x;V.family();return ui.vis.join()}");
ok('التصفية حسب الحالة وتعدد الزوجات',Z("[vf('متعدد'),vf('*'),vf('متزوج'),vf('زوجة شهيد'),vf('')]")==='["p1,p2","p1,p2,p4","p1,p3","p4","p1,p2,p3,p4"]',Z("[vf('متعدد'),vf('*'),vf('متزوج')]"));
ok('هوية كل زوجة تبقى لصاحبتها',Z('wivesOf(db.people[0])')==='[{"n":"س","d":""},{"n":"ص","d":"222222222"}]');
{const rows=l.run('famRows(db.people)');l.run('globalThis.IMX=null;useImport=x=>{IMX=x}');l.X=rows;l.run('globalThis.rs=readSheet;readSheet=async()=>famRows(db.people).map(r=>r.map(String))');await l.run("xlFile({name:'x.xlsx'})");ok('تصدير واستيراد إكسل يحفظ الزوجات',Z("[IMX[0][1][0].wifeName,IMX[0][1][0].wifeId]")==='["س، ص","—، 222222222"]',Z('IMX'));l.run('readSheet=rs')}
// أبناء كل زوجة
l.run("db.people=[];IX=null;personForm();F.save({...F.v,name:'أب وهمي',members:6,sts:'متزوج',wn:'2',wn1:'أمل',wd1:'111111111',wn2:'سعاد',wd2:''});globalThis.D=db.people[0].id;A.depM(D+':0');F.save({...F.v,name:'ابن أمل'});A.depM(D+':1');F.save({...F.v,name:'بنت سعاد',rel:'ابنة'});A.dep(D);globalThis.M0=F.v.mom;F.save({...F.v,name:'ابن سابق',mom:'+',momN:'هند'});A.dep(D);F.save({...F.v,name:'جدة',rel:'أم',mom:'أمل'})");
ok('بعد الإضافة تُفتح صفحة الشخص',l.run("location.hash.replace('#','')==='person/'+D"));
ok('كل ابن مع أمه',Z("[M0,db.people[0].deps.map(d=>[d.name,d.mom||''])]")==='["",[["ابن أمل","أمل"],["بنت سعاد","سعاد"],["ابن سابق","هند"],["جدة",""]]]',Z('db.people[0].deps'));
const KV=()=>l.run("kidsView(P(D)).replace(/<[^>]+>/g,' ').replace(/\\s+/g,' ')");
{const v=KV();ok('الصفحة تعرض أبناء كل زوجة',v.includes('أبناء أمل (1)')&&v.includes('أبناء سعاد (1)')&&v.includes('أبناء هند (ليست ضمن الزوجات) (1)')&&v.includes('أفراد آخرون (1)'),v)}
l.run("db.people.push({id:'kid',name:'ابن له سجل',family:true,region:'غزة',father:D});IX=null");ok('ابن له سجل مستقل ينتظر تحديد أمه',KV().includes('أبناء لم تُحدد أمهم (1)'));l.run("A.depMom(D+':kid');F.save({mom:'سعاد'})");ok('تحديد أم الابن المسجل',KV().includes('أبناء سعاد (2)')&&!KV().includes('لم تُحدد أمهم'),KV());
l.run("personForm(P(D));F.save({...F.v,wn1:'أمل محمد'})");ok('تصحيح اسم الزوجة يتبعه أبناؤها',l.run("P(D).deps[0].mom")==='أمل محمد'&&l.run("P(D).deps.find(d=>d.pid).mom")==='سعاد');
l.run("personForm(P(D));F.save({...F.v,wn:'1',wn1:'سعاد',wd1:''})");ok('حذف زوجة لا يضيع أبناءها ولا ينقلهم',l.run("P(D).deps[0].mom")==='أمل محمد'&&KV().includes('أبناء أمل محمد (ليست ضمن الزوجات) (1)')&&KV().includes('أبناء سعاد (2)'),KV());
l.run("A.depEd(D+':1');F.save({...F.v,name:'بنت معدلة'})");ok('تعديل فرد',l.run("P(D).deps[1].name+P(D).deps[1].mom")==='بنت معدلةسعاد');
l.run("personForm(P(D));globalThis.B1=[F.check({...F.v,birth:'2999-01-01'}),F.check({...F.v,wb1:'1800-01-01'})];F.save({...F.v,birth:'1980-05-01',wn:'2',wn1:'سعاد',wn2:'ليلى',wd2:'333333333',wb2:'1990-02-03',phone:'0590000009'});personForm(P(D));globalThis.B2=[F.v.birth,F.v.wb1,F.v.wb2]");
ok('تاريخ الميلاد لرب الأسرة والزوجات',Z('[B1.filter(Boolean).length,B2]')==='[2,["1980-05-01","","1990-02-03"]]',Z('[B1,B2]'));
{const r=l.run("JSON.stringify(memRows([P(D)]).map(r=>[r[1],r[2],r[4],r[6],r[9]]))");l.run("globalThis.MR=memRows([P(D)])");ok('الكشف سطر لكل فرد',l.run("MR.length===1+1+2+5&&MR.every(r=>r.length===15)&&MR[1][2]==='رب الأسرة'&&MR[1][4]==='1980-05-01'&&MR[3][1]==='ليلى'&&MR[3][4]==='1990-02-03'&&MR.slice(1).every(r=>r[7]==='أب وهمي')"),r);
 ok('ابن له أسرة في الكشف لا يُكرر',l.run("memRows([P(D),P('kid')]).filter(r=>r[1]==='ابن له سجل').length")===1);
 ok('سطر التاريخ لا يظهر كفرد',l.run("!kidsOf(P(D)).some(d=>d.meta)&&!kidsView(P(D)).includes('undefined')"));
 l.run("globalThis.rs=readSheet;readSheet=async()=>MR.map(r=>r.map(String));globalThis.IMX=null;globalThis.ui0=useImport;useImport=x=>{IMX=x}");await l.run("xlFile({name:'x.xlsx'})");l.run("globalThis.keepP=db.people;db.people=[];IMP.family(IMX[0][1])");
 ok('استيراد الكشف يرجع الأسرة بأفرادها وتواريخها',l.run("db.people.length===1&&JSON.stringify(memRows(db.people).map(r=>r.map(String)))===JSON.stringify(MR.map(r=>r.map((c,i)=>String(c).replace('ابن / ابنة','ابن')))).replace('x','x')")||l.run("JSON.stringify(memRows(db.people).slice(1).map(r=>r[1]+r[2]+r[4]+r[6]).sort())===JSON.stringify(MR.slice(1).map(r=>r[1]+r[2].replace('ابن / ابنة','ابن')+r[4]+r[6]).sort())"),Z('[memRows(db.people),MR]'));
 l.run("IMP.family(IMX[0][1])");ok('إعادة الاستيراد لا تكرر الأفراد',l.run("db.people.length===1&&memRows(db.people).length===MR.length"));l.run("db.people=keepP;IX=null;readSheet=rs");
 ok('تواريخ إكسل بصيغ مختلفة',Z("['2001-05-30','30/5/2001','37041','','نص','2001'].map(dISO)")==='["2001-05-30","2001-05-30","2001-05-30","","",""]',Z("['2001-05-30','30/5/2001','37041','','نص','2001'].map(dISO)"))}
l.run("db.people.push({id:'w1',name:'أرملة وهمية',family:true,notes:'أرملة'});IX=null;A.dep('w1')");ok('الأرملة: أبناؤها لها بلا سؤال عن الأم',l.run("!F.fields.some(f=>f.k==='mom')"));
l.run("db.people=[]");
// التقرير
l.run(setup);l.run("me.admin=true;db.buys=[];db.sales=[];db.tx=[];db.charges=[];db.items=[{id:'k',name:'خيار',cat:'خضار',price:15,unit:'kg'},{id:'h',name:'بيض',cat:'ألبان',price:2,unit:'pc',cost:1}];addTx=o=>db.tx.push({st:'ok',date:today(),time:'10:00',...o});db.buys.push({id:'b1',item:'k',date:'2020-01-01',time:'08:00',how:'kg',n:20,cost:10,qty:20,amt:200,paid:200});const S=(id,date,pay,items,amt)=>db.sales.push({id,no:'N-'+id,date,time:'09:00',cat:'x',amt,note:'',pay,pid:null,items,by:'ب'});S('r1','2020-01-05','cash',[['خيار',.4,15,'k',6],['بيض',3,2,'h',6]],11);S('r2','2020-01-06','cash',[],7);S('r3','2020-01-06','bank',[['خيار',1,15,'k',15]],15);S('r4','2020-02-01','cash',[['خيار',2,15,'k',30]],30);db.tx.push({id:'z',cat:'sale',ref:'r3',st:'pending',book:'stall',dir:'in',amt:15,date:'2020-01-06',acc:'bank'});globalThis.RP=stallRep('all','2020-01-01','2020-01-31')");
const J=x=>l.run('JSON.stringify('+x+')');
ok('التقرير: المتبقي الآن',J("RP.secs[0].rows.find(r=>r[0]==='خيار')")==='["خيار","خضار",[16.6,"كغم"],10,15,166,249]',J('RP.secs[0].rows'));
ok('التقرير: مجموع التفاصيل = مجموع الأصناف = المبيعات',J("[RP.secs[1].total[2],r2(RP.secs[1].rows.reduce((s,r)=>s+r[2],0)),RP.secs[2].total[5],r2(RP.secs[2].rows.reduce((s,r)=>s+r[5],0)),RP.sum[0][1]]")==='[18,18,18,18,18]',J('RP'));
ok('التقرير: الخصم سطر وغير المؤكد منفصل والفترة صحيحة',J("[RP.secs[2].rows.filter(r=>r[2]==='خصم').length,RP.secs[2].rows.length,RP.secs[3].total[5],RP.secs.length]")==='[1,4,15,4]',J('RP.secs[2].rows'));
ok('التقرير: الأقسام حسب الاختيار',J("[stallRep('left','0000','9999').secs.length,stallRep('sold','2020-02-01','2020-02-28').secs.map(k=>k.name).length]")==='[1,2]');
ok('ملف Excel: كل الأسطر بعدد أعمدة العنوان',l.run("repSheets(RP).slice(1).every(k=>k.rows.every(r=>r.length===k.rows[0].length))&&xlsx(repSheets(RP)).size>1000"));
{const p=Buffer.from(await l.run("pdfFile([{w:1,h:1,b:new Uint8Array(9)},{w:1,h:1,b:new Uint8Array(5)}])").arrayBuffer()).toString('latin1'),x=+p.match(/startxref\n(\d+)/)[1],o=[...p.slice(x).matchAll(/(\d{10}) 00000 n/g)].map(m=>+m[1]);ok('ملف PDF: الفهرس يشير لكل عنصر',p.startsWith('%PDF')&&p.slice(x,x+4)==='xref'&&o.length===8&&o.every((q,i)=>p.slice(q).startsWith((i+1)+' 0 obj')))}
// 12. صلاحية تأكيد الحوالات مستقلة
const join=async(n,p)=>{const d=await device();await d.act('cUp',{...acc(n),c_n:n+' تجربة',c_c:code});await rpc(tokA(),'app_team_set',{p_user:B.users.get(n+'@example.test').id,p_name:n+' تجربة',p_admin:false,p_active:true,p_perms:p});await d.sync();return d};
const ac=await join('account',{stall:true,confirm:true}),ed=await join('editor',{stall:true,del:true}),se=await join('plain',{stall:true});
await se.do("mutate('x',()=>{for(const n of[1,2,3]){db.sales.push({id:'ws'+n,date:today(),time:'10:00',cat:'c',amt:n,note:'',pay:'bank',pid:null,items:[]});addTx({id:'wt'+n,dir:'in',cat:'sale',book:'stall',amt:n,acc:'bank',ref:'ws'+n})}})");
await ac.sync();await ed.sync();const stt=async i=>(await B.pg.query("select data->>'st' s from app_records where id=$1",[i])).rows[0].s;
await ed.do("mutate('x',()=>{db.tx.find(t=>t.id==='wt1').st='ok'})");await se.do("mutate('x',()=>{db.tx.find(t=>t.id==='wt1').st='ok'})");
ok('من يملك التعديل فقط أو البائع لا يؤكد حتى بتجاوز الواجهة',await stt('wt1')==='pending'&&ed.run('canOk()')===false&&se.run("db.tx.find(t=>t.id==='wt1').st")==='pending');
await se.do("mutate('x',()=>addTx({id:'wt9',dir:'in',cat:'sale',book:'stall',amt:5,acc:'bank',st:'ok'}))");ok('لا يمكن تسجيل حوالة مؤكدة مباشرة',(await B.pg.query("select 1 from app_records where id='wt9'")).rows.length===0);
await ac.do("A.okT('wt1')");ok('المحاسب يؤكد',await stt('wt1')==='ok');
await ac.do("form=o=>o.save({pid:'new:مدين جديد'});A.noT('wt2')");await se.sync();ok('المحاسب يحوّل ما لم يصل إلى دين',await stt('wt2')==='rejected'&&se.run("db.sales.find(s=>s.id==='ws2').pay")==='debt'&&se.run("bookDue('stall').ILS")===ac.run("bookDue('stall').ILS"),JSON.stringify([...ac.log]));
await ac.do("mutate('x',()=>{db.tx.find(t=>t.id==='wt3').amt=99})");await ac.do("mutate('x',()=>{db.sales=db.sales.filter(s=>s.id!=='ws3')})");
ok('المحاسب لا يعدّل المبلغ ولا يحذف',(await B.pg.query("select 1 from app_records where (id='wt3' and (data->>'amt')::numeric=3) or (id='ws3' and not deleted)")).rows.length===2);
await ed.do("mutate('x',()=>{db.tx.find(t=>t.id==='wt3').amt=4})");ok('ومن يملك التعديل يعدّل المبلغ',(await B.pg.query("select data->>'amt' a from app_records where id='wt3'")).rows[0].a==='4');
await se.do("mutate('x',()=>{db.items.length||db.items.push({id:'pi',name:'ص',cat:'c',unit:'kg',price:5})});buySave([{item:db.items[0].id,how:'kg',n:1,cost:2,per:0,qty:1,amt:2},{item:db.items[0].id,how:'kg',n:1,cost:3,per:0,qty:1,amt:3}],{pay:'debt',pid:'new:مورد مزامنة',date:today(),ino:'S1',img:'data:image/jpeg;base64,QUJD'})");await ac.sync();
ok('الفاتورة وصورتها تصل لباقي الأجهزة',ac.run("(g=>g?.l.length===2&&g.rem===5&&g.img?.img==='data:image/jpeg;base64,QUJD')(buyGroups().find(g=>g.h.ino==='S1'))")===true,JSON.stringify([...se.log]));
// 13. حساب لكل فرد: يقرأ بياناته فقط
await a2.sync();await a2.do("mutate('x',()=>{db.people.push({id:'fa',name:'رب أسرة تجربة',family:true,phone:'0590000055',nid:'444444444',region:'غزة',wife:'زوجة أولى، زوجة ثانية',wifeId:'555555555، 666666666',notes:'متزوج - ملاحظة سرية للإدارة',fund:{from:'2020-01',to:'2020-02',fees:[{from:'2020-01',v:10}]},deps:[{name:'ولد تجربة',rel:'ابن',birth:'2010-01-01',nid:'777777777',mom:'زوجة أولى'},{meta:1,birth:'1980-01-01',wb:['1981-01-01','1982-02-02']}]},{id:'fz',name:'شخص غيره',family:true,nid:'888888888'});addTx({id:'ftx',dir:'in',cat:'receipt',book:'fund',pid:'fa',amt:5,note:'دفعته'});addTx({id:'ztx',dir:'in',cat:'receipt',book:'fund',pid:'fz',amt:9,note:'دفعة غيره'});db.charges.push({id:'fch',book:'stall',pid:'fa',date:today(),amt:30,note:'دين له'},{id:'zch',book:'stall',pid:'fz',date:today(),amt:40,note:'دين غيره'})})");
a2.run("globalThis.MD='';modal=(t,b)=>{MD=t+b}");const PW=x=>a2.run("((m=>m?m.slice(1):[])(MD.match(/num[^>]*>(\\d+)<[\\s\\S]*num[^>]*>(123456789)</))).join()").split(',');
const cd=async(x,ph)=>{a2.run("MD='';form=o=>{globalThis.F=o}");await a2.run("A.acN('"+x+"')");if(ph)await a2.run("F.save({phone:'"+ph+"'})");return PW()};
const newAcc=async([ph,pw])=>{const d=await device();await d.act('cIn',{c_e:ph,c_p:pw});await d.sync();return d};const mid=ph=>B.pg.query('select id from auth.users where email=$1',[ph+'@phone.invalid']).then(r=>r.rows[0]?.id);
const hc=await cd('fa:h'),hd=await newAcc(hc),own=hd.run("V.mine()"),raw=()=>JSON.stringify(Object.entries(hd.disk));
ok('إنشاء الحساب برقم جواله بضغطة ويدخل فوراً',hc[0]==='0590000055'&&/^123456789$/.test(hc[1])&&hd.run("me.name+me.link.pid+Cloud.viewer()")==='رب أسرة تجربةfatrue',JSON.stringify([...hd.log]));
ok('يرى بياناته وأسرته وحساباته',['444444444','زوجة ثانية','ولد تجربة','1980-01-01','دين له','دفعته'].every(x=>own.includes(x))&&own.includes('45 ₪'),own);
ok('لا يصل لجهازه أي شيء عن غيره ولا ملاحظات الإدارة',!/شخص غيره|888888888|دفعة غيره|دين غيره|سرية/.test(raw()+own)&&hd.run("db.people.length+db.tx.length+db.charges.length+db.books.length")===0);
ok('شاشته بلا أي زر تعديل',!/data-a=/.test(own.replace(/data-a="(back|cPw|fmine)"/g,''))&&hd.run("navs().map(n=>n[0]).join()")==='mine',(own.match(/data-a="\w+"/g)||[]).join());
ok('العرض لا يغيّر حالة التطبيق',hd.run("me.admin===false&&RO===false&&db.people.length===0"));
const tk=d=>JSON.parse(d.disk[ck]).access;let zr=await rpc(tk(hd),'app_push',{p:[{c:'people',id:'fa',base:0,d:{id:'fa',name:'مخترق'}},{c:'tx',id:'hx',base:0,d:{id:'hx',date:'2026-01-01',amt:1,book:'fund',pid:'fa'}},{c:'log',id:'lx',base:0,d:{id:'lx',m:'x'}},{c:'charges',id:'fch',base:0,del:true}]});
ok('الخادم يرفض أي كتابة من القارئ',zr[1].every(x=>x.s==='denied'||x.s==='conflict')&&(await B.pg.query("select 1 from app_records where id in('hx','lx') or data->>'name'='مخترق' or (id='fch' and deleted)")).rows.length===0,JSON.stringify(zr));
zr=await rpc(tk(hd),'app_pull',{p_since:0});ok('السحب العام لا يعطيه إلا إعدادات العنوان',zr[1].rows.every(x=>x.c==='settings'),JSON.stringify(zr[1].rows.map(x=>x.c)));
ok('القارئ لا يصدر رموزاً ولا يغيّر صلاحياته',/NOT_ADMIN/.test((await rpc(tk(hd),'app_account',{p_phone:'0590000077',p_pid:'fz'}))[1].message)&&/NOT_ADMIN/.test((await rpc(tk(hd),'app_team_set',{p_user:await mid('0590000055'),p_name:'xx',p_admin:true,p_active:true,p_perms:{}}))[1].message));
ok('دالة داخلية مغلقة',/permission denied/.test((await rpc(tk(hd),'app_who',{p_org:JSON.parse(a.disk[ck]).org,p_pid:'fz',p_k:''}))[1]?.message||''));
ok('كلمة المرور محفوظة مشفّرة فقط',(await B.pg.query('select encrypted_password p from auth.users where email=$1',['0590000055@phone.invalid'])).rows[0].p.startsWith('$2a$10$')&&!JSON.stringify((await B.pg.query('select * from app_records')).rows).includes(hc[1]));
const ar=await newAcc(['٠٥٩٠٠٠٠٠٥٥',hc[1].replace(/\d/g,x=>'٠١٢٣٤٥٦٧٨٩'[x])]);ok('الدخول بأرقام عربية',ar.run('me?.name')==='رب أسرة تجربة');const br=await newAcc(['+970590000055','11111111']);ok('كلمة خاطئة لا تدخل',br.run('me')===null);
// تغيير كلمة المرور
hd.run("form=o=>{globalThis.F=o}");await hd.run("A.cPw()");ok('التنبيه للكلمة الأولى',own.includes('غيّرها'));
ok('رفض الكلمات السهلة والقصيرة وغير المتطابقة',hd.run("['1234','123456789','11111111','0590000055','87654321'].every(x=>F.check({a:x,b:x}))&&!!F.check({a:'27418365',b:'27418366'})&&!F.check({a:'27418365',b:'27418365'})"));
await hd.run("F.save({old:'99999999',a:'27418365',b:'27418365'})");ok('لا تتغير دون الكلمة الحالية',(await newAcc(['0590000055','27418365'])).run('me')===null);
await hd.run("F.save({old:'"+hc[1]+"',a:'27418365',b:'27418365'})");const n1=await newAcc(['0590000055','27418365']),n0=await newAcc(hc);ok('تغيير كلمة المرور يعمل وتتوقف القديمة',n1.run('me?.name')==='رب أسرة تجربة'&&n0.run('me')===null&&!hd.run("V.mine()").includes('غيّرها'),JSON.stringify([...hd.log]));
await a2.sync();ok('من له حساب لا يُنشأ له حساب ثانٍ',(await cd('fa:h'))[0]===''&&(await B.pg.query("select count(*)::int n from app_members where pid='fa' and k=''")).rows[0].n===1);
ok('رقم مستخدم لشخص آخر مرفوض',(await cd('fa:w:1','0590000055'))[0]==='');
const wd=await newAcc(await cd('fa:w:1','0590000061')),wv=wd.run('V.mine()');ok('الزوجة ترى بياناتها وحدها',wd.run('me.name')==='زوجة ثانية'&&['666666666','1982-02-02','رب أسرة تجربة'].every(x=>wv.includes(x))&&!/555555555|444444444|777777777|دين له/.test(wv+JSON.stringify(Object.entries(wd.disk))),wv);
const sd=await newAcc(await cd('fa:d:0','0590000062')),sv=sd.run('V.mine()');ok('الابن يرى بياناته وحدها',['777777777','2010-01-01','زوجة أولى'].every(x=>sv.includes(x))&&!/444444444|555555555|دين له/.test(sv+JSON.stringify(Object.entries(sd.disk))),sv);
a2.run("form=o=>{globalThis.F=o};personForm(P('fa'))");await a2.do("F.save({...F.v,wn:'1',wn1:'زوجة ثانية',wd1:'666666666',wb1:'1982-02-02'})");await wd.sync();ok('حذف زوجة لا يعطي حسابها لغيرها',wd.run("V.mine()").includes('666666666'));
await a2.do("A.depEd('fa:0');F.save({...F.v,birth:'2011-11-11'})");await sd.sync();ok('تعديل المدير يصل للابن ويبقى حسابه',sd.run("V.mine()").includes('2011-11-11'),sd.run("V.mine()"));
await a2.do("personForm(P('fa'));F.save({...F.v,wn1:'امرأة أخرى',wd1:'999999999'})");await wd.sync();ok('استبدال الزوجة يوقف حساب السابقة',wd.run("V.mine()").includes('لم يعد موجوداً')&&!JSON.stringify(Object.entries(wd.disk)).includes('999999999'));
await rpc(tokA(),'app_team_set',{p_user:await mid('0590000055'),p_name:'رب أسرة تجربة',p_admin:false,p_active:true,p_perms:{fund:true}});await hd.sync();
ok('صلاحية من المدير تفتح القسم وتبقى «بياناتي»',hd.run("!Cloud.viewer()&&navs().map(n=>n[0]).join()")==='home,fund,mine'&&hd.run("V.mine()").includes('دين له')&&hd.run("db.charges.length")===0);
await hd.do("mutate('x',()=>addTx({id:'hok',dir:'in',cat:'receipt',book:'fund',pid:'fa',amt:5}))");ok('ويستطيع الإضافة في قسمه فقط',(await B.pg.query("select 1 from app_records where id='hok'")).rows.length===1);
a2.run("MD=''");a2.run("team0=null");await a2.run("Cloud.usersHTML()");await new Promise(r=>setTimeout(r,60));await a2.run("A.acR('"+await mid('0590000055')+"')");await a2.run("F.save({phone:'0590000056'})");const rs=PW();
const o1=await newAcc(['0590000055','27418365']),o3=await newAcc(rs);ok('كلمة جديدة من المدير مع تغيير الرقم',rs[0]==='0590000056'&&o1.run('me')===null&&o3.run('me?.name')==='رب أسرة تجربة',rs.join());
ok('إصدار كلمة جديدة يُنهي الجلسات القديمة',(await B.call('/auth/v1/token?grant_type=refresh_token',{refresh_token:JSON.parse(hd.disk[ck]).refresh}))[0]===400);
// مستخدم للعمل برقم جواله، ثم ربطه بسجله
await a2.run("A.acS()");a2.run("MD=''");await a2.run("F.save({name:'محاسب جديد',phone:'0590000070',p_stall:true})");const wk=PW(),wkd=await newAcc(wk);ok('إضافة مستخدم للعمل بصلاحياته',wkd.run("me.name+can('stall')+can('fund')")==='محاسب جديدtruefalse',wk.join());
await cd('fz:h','0590000070');await wkd.sync();ok('نفس الرقم يُربط بسجله دون حساب ثانٍ',wkd.run("me.link?.pid+can('stall')")==='fztrue');
ok('المدير بالبريد لا تُغيَّر كلمته من هنا',/EMAIL_ACCOUNT/.test((await rpc(tokA(),'app_account',{p_phone:'0590000088',p_user:B.users.get('admin@example.test').id}))[1].message));
// بحث الأصناف والفاتورة الحرارية
l.run("db.items.push({id:'q1',name:'بندورة طازجة',cat:'خضار بحث',unit:'pc',price:4},{id:'q2',name:'بندورة كرزية',cat:'أخرى بحث',unit:'pc',price:6},{id:'q3',name:'أناناس',cat:'خضار بحث',unit:'pc',price:9},{id:'q4',name:'أناناس محذوف',cat:'خضار بحث',unit:'pc',price:9,off:true});ui.cat='خضار بحث'");
ok('بحث الأصناف في كل الأقسام',l.run("[itemsQ('بندوره'),itemsQ('طازجه بندورة'),itemsQ('اناناس'),itemsQ('غير موجود'),itemsQ('')].map(x=>x.map(i=>i.id).join('+')).join()")==='q1+q2,q1,q3,,q1+q3',l.run("[itemsQ('بندوره'),itemsQ('')].map(x=>x.map(i=>i.id).join('+')).join()"));
l.run("ui.cart=[];ui.stall='pos';iqGo({value:'بندورة',dataset:{iq:'cart'}})");ok('Enter لا يختار عند تعدد النتائج',l.run("ui.cart.length")===0);
l.run("ui.iq='اناناس';iqGo({value:'اناناس',dataset:{iq:'cart'}})");ok('Enter يضيف الصنف الوحيد ويمسح البحث',l.run("ui.cart.length===1&&ui.cart[0].id==='q3'&&ui.iq===''"));
l.run("A.saleSave();globalThis.DD=null;docModal=d=>{DD=d};invoice(db.sales.at(-1))");const rh=l.run("rollHTML(DD)");ok('الفاتورة الحرارية فيها الصنف والرقم والمجموع',rh.includes('أناناس')&&rh.includes(l.run("db.sales.at(-1).no"))&&rh.includes('<b><span class="num">9</span></b>')&&rh.includes('<span class="num">9</span> شيكل')&&!rh.includes('₪')&&rh.includes('شكراً'),rh);
ok('الفاتورة تبدأ من أعلى الرول دون فرض مقاس',l.run("ROLL.includes('margin:0')&&!/size/.test(ROLL)"));
ok('الفاتورة بعيدة عن الحافة اليمنى والمسافة قابلة للضبط',l.run("const w=()=>rollHTML(DD).match(/padding-right:([\\d.]+)mm/)[1];const z0=w();A.rollR('20');const z1=w();A.rollR('0');[z0,z1,w()].join()")==='15.5,21.5,1.5');
await a2.sync();const rq=(await B.pg.query("select count(*)::int n from app_records where data ? 'rollR'")).rows[0].n;a2.run("A.rollR('15')");await a2.sync();await a2.sync();ok('مسافة الطابعة تبقى على الجهاز ولا تنتقل لغيره',a2.run("db.settings.rollR")===15&&rq===0&&(await B.pg.query("select count(*)::int n from app_records where data ? 'rollR'")).rows[0].n===0);
// إنشاء حساب للكل
await a2.do("mutate('x',()=>{db.people.push({id:'g1',notes:'متزوج',name:'جماعي أول',family:true,phone:'0590000081'},{id:'g2',notes:'مطلق - ملاحظة',name:'جماعي ثان',family:true,phone:'0590000082'},{id:'g3',notes:'أرملة',name:'جماعي مكرر',family:true,phone:'0590000081'},{id:'s1',name:'أعزب أول',notes:'أعزب - ملاحظة',family:true,phone:'0590000091'},{id:'s2',name:'بلا حالة',family:true,phone:'0590000092'},{id:'g4',notes:'متزوج',name:'جماعي بلا رقم',family:true},{id:'g5',name:'ليس من العائلة',phone:'0590000085'})})");
const tm=async()=>{a2.run("A.cTeam()");a2.run("Cloud.usersHTML()");await new Promise(r=>setTimeout(r,120))};await tm();
ok('زر إنشاء حساب للكل ظاهر',/data-a="acAll"/.test(a2.run("Cloud.usersHTML()")));
a2.run("MD='';ask=(t,m,y,f)=>{globalThis.GO=f()};SV=null;save=(b,n)=>{SV=n};xlsx=s=>{globalThis.XR=s[0].rows}");a2.run("A.acAll()");await a2.run("GO");
const lst=a2.run("MD"),pwOf=n=>(lst.match(new RegExp(n+'[\\s\\S]*?كلمة المرور: <b>(123456789)'))||[])[1];
ok('أُنشئت حسابات أصحاب الأرقام بالكلمة الافتراضية',!!pwOf('جماعي أول')&&!!pwOf('جماعي ثان')&&pwOf('جماعي أول')==='123456789',lst);
ok('الرقم المكرر يظهر بسببه ولا يوقف الباقي',/لم يُنشأ لهم حساب[\s\S]*جماعي مكرر/.test(lst)&&!/ليس من العائلة|جماعي بلا رقم/.test(lst),lst);
const g2=await newAcc(['0590000082',pwOf('جماعي ثان')]);ok('صاحب الحساب الجماعي يدخل ويقرأ فقط',g2.run("me?.link?.pid+Cloud.viewer()")==='g2true');
a2.run("A.acX()");ok('كشف الحسابات Excel',a2.run("XR.some(r=>r[0]==='جماعي أول'&&r[1]==='0590000081'&&/^123456789$/.test(r[2]))"));
ok('كلمات المرور لا تُحفظ على جهاز المدير',!JSON.stringify(Object.entries(a2.disk)).includes(pwOf('جماعي أول')));
const nm=()=>B.pg.query('select count(*)::int n from app_members').then(r=>r.rows[0].n),n9=await nm();
await a2.do("mutate('x',()=>{P('g3').phone='0590000083';db.people.push({id:'g6',notes:'زوجة شهيد',name:'جماعي سادس',family:true,phone:'0590000086'})})");await tm();a2.run("A.acAll()");a2.online=false;await a2.run("GO");
ok('انقطاع الإنترنت يوقف بوضوح ولا ينشئ شيئاً',a2.run("MD").includes('توقف الإنشاء')&&await nm()===n9,a2.run("MD"));
a2.online=true;await tm();a2.run("A.acAll()");await a2.run("GO");ok('إعادة الضغط تكمل الباقي دون تكرار',await nm()===n9+2&&(await B.pg.query("select pid from app_members where pid like 'g%' group by pid having count(*)>1")).rows.length===0,a2.run("MD"));
ok('التحية حسب الوقت',a2.run("[[0,5],[8,30],[11,59],[12,0],[18,7],[23,59]].map(([h,m])=>{const x=hello(new Date(2026,11,24,h,m));return x.g.slice(0,4)+x.t}).join('|')")==='صباح12:05 ص|صباح8:30 ص|صباح11:59 ص|مساء12:00 م|مساء6:07 م|مساء11:59 م'&&a2.run("hello(new Date(2026,11,24,8)).d").startsWith('الخميس، 24 '),a2.run("hello(new Date(2026,11,24,8)).d"));
ok('تصنيف الحالات',a2.run("[['متزوج'],['مطلق'],['مطلقة'],['أرملة'],['أرمل'],['زوجة شهيد - س'],['متعدد الزوجات'],['أعزب'],['أعزب - س'],[''],['',{wife:'س'}],['',{deps:[{name:'و',rel:'ابن'}]}],['',{deps:[{name:'أ',rel:'أخ'}]}],['',{deps:[{meta:1,birth:'1990-01-01',wb:[]}]}]].map(([n,o])=>Cloud.accGrp({id:'zz',notes:n,...o})).join()")==='auto,auto,auto,auto,auto,auto,auto,one,one,none,auto,auto,none,none');
ok('الأعزب ومن لا حالة له بلا حساب تلقائي',(await B.pg.query("select 1 from app_members where pid in('s1','s2')")).rows.length===0);
await tm();const uh=a2.run("Cloud.usersHTML()");ok('الأعزب في قسم منفصل بزر يدوي',/العزاب \(\d+\)[\s\S]*data-x="s1:h"/.test(uh)&&/الحالة غير محددة[\s\S]*data-x="s2:h"/.test(uh));
const s1=await newAcc(await cd('s1:h'));ok('المدير يضيف الأعزب بنفسه فيدخل',s1.run("me?.link?.pid+Cloud.viewer()")==='s1true');
// صندوق العائلة: إشعارات المشتركين
await a2.do("mutate('x',()=>{P('g2').fund={from:thisM(),fees:[{from:thisM(),v:50}],note:'سر الإدارة'}})");await g2.sync();
const mv=g2.run('V.mine()');ok('المشترك يرى صندوقه وزر رفع الإشعار دون ملاحظة الإدارة',mv.includes('data-a="fmine"')&&!/سر الإدارة/.test(mv+JSON.stringify(Object.entries(g2.disk))),mv.slice(0,900));
g2.run("form=o=>{globalThis.F=o};A.fmine()");await g2.run("F.save({...F.v,amt:50,acc:'bank',note:'مرجع 77',img:'data:image/jpeg;base64,QUJD'})");await g2.sync();await a2.sync();
ok('إشعار المشترك يصل للمدير ولا يُحسب قبل التأكيد',a2.run("proofs().length===1&&proofs()[0].pid==='g2'&&proofs()[0].img.length>20&&fundRow(P('g2'),thisM()).paid")===0&&g2.run('V.mine()').includes('بانتظار التأكيد')&&!JSON.stringify(Object.entries(g2.disk)).includes('QUJD'));
{const q={id:'pr_test12345',month:'2026-01',date:'2026-01-05',amt:5,acc:'bank'},T=async x=>(await rpc(tk(g2),'app_proof',{p:{...q,...x}}))[1]?.message||'ok';
ok('الخادم يرفض الإشعار غير السليم',(await Promise.all([{amt:-1},{amt:'5'},{acc:'x'},{month:'2026-13'},{img:'javascript:1'},{id:'x'},{note:'س'.repeat(201)}].map(T))).every(x=>/BAD_PROOF/.test(x)));
ok('غير المشترك لا يرفع إشعاراً',/NO_FUND/.test((await rpc(tk(s1),'app_proof',{p:q}))[1]?.message)&&/NO_FUND/.test((await rpc(tk(wd),'app_proof',{p:q}))[1]?.message));
await T({pid:'fa'});await T({});ok('الإشعار يُسجل باسم صاحبه ولا يتكرر',JSON.stringify((await B.pg.query("select data->>'pid' p from app_records where id='pr_test12345'")).rows)==='[{"p":"g2"}]');
for(const i of[1,2,3])await T({id:'pr_more0000'+i});ok('حد للإشعارات المعلقة',/TOO_MANY/.test(await T({id:'pr_more00009'})))}
await a2.sync();const f0=a2.run("cashOf({book:'fund'}).ILS||0");a2.run("globalThis.JP=null;fundJPG=t=>{JP=t}");
const fp=await join('fundonly',{fund:true});await fp.do("mutate('x',()=>{db.proofs[0].st='ok'})");ok('من لا يملك التأكيد لا يؤكد إشعاراً',fp.run('canOk()')===false&&(await B.pg.query("select 1 from app_records where coll='proofs' and data->>'st'<>'pending'")).rows.length===0);
const pq=a2.run("proofs().find(q=>q.note==='مرجع 77').id");await a2.run("A.fok('"+pq+"')");await a2.sync();await g2.sync();await fp.sync();
ok('التأكيد يضيف الدفعة والسند والصورة مرة واحدة',a2.run("[(cashOf({book:'fund'}).ILS||0),typeof JP.no,JP.month===thisM(),JP.img.length>20,fundRow(P('g2'),thisM()).st,!proofs().some(q=>q.id==='"+pq+"')].join()")===(f0+50)+',number,true,true,paid,true',a2.run("JSON.stringify(JP)"));
ok('الأجهزة الأخرى والمشترك يرون التأكيد',fp.run("db.tx.some(t=>t.id==='pf_"+pq+"')&&fundRow(P('g2'),thisM()).st")==='paid'&&g2.run('V.mine()').includes('تم التأكيد'));
a2.run("ask=(a,b,c,f)=>f();A.fno('pr_test12345')");await a2.sync();await g2.sync();ok('الرفض لا يضيف مالاً ويظهر للمشترك',a2.run("cashOf({book:'fund'}).ILS")===f0+50&&g2.run('V.mine()').includes('لم يُقبل'));
// كل خيارات اللوحة
a2.run("form=o=>{globalThis.F=o};copy=t=>{globalThis.CP=t};waGo=(p,t)=>{globalThis.WA=[p,t]};shareText=(t,x)=>{globalThis.SH=x}");
a2.run("db.people.push({id:'lw',name:'مشترك لوحة',family:true});A.member('');F.save({pid:'lw',phone:'0590000099',note:'يدفع عن والده',fee:100,from:addM(thisM(),-1),open:30})");const nid=a2.run("db.people.find(p=>p.name==='مشترك لوحة').id"),fr=()=>a2.run("(x=>[x.prev,x.tot,x.need,x.due,x.mrem,x.st].join())(fundRow(P('"+nid+"'),thisM()))");
ok('إضافة مشترك برقمه ورصيده السابق وملاحظته',fr()==='30,30,200,170,100,unpaid'&&a2.run("P('"+nid+"').phone+P('"+nid+"').fund.note")==='0590000099يدفع عن والده',fr());
await a2.run("ui.fm=thisM();A.payM('"+nid+"');F.save({...F.v,amt:40})");await a2.sync();await new Promise(r=>setTimeout(r,60));ok('دفعة جزئية وسندها',fr()==='30,70,200,130,60,partial'&&a2.run("JP.pid")===nid,fr());
a2.run("A.fexp();F.save({...F.v,note:'مساعدة زواج',ben:'فلان',amt:20})");const xv=a2.run("ui.fund='exp';V.fund()");ok('المصروف يُخصم ويظهر المستفيد',a2.run("cashOf({book:'fund'}).ILS")===f0+50+30+40-20&&xv.includes('<b>مساعدة زواج</b>')&&xv.includes('فلان'),a2.run("cashOf({book:'fund'}).ILS"));
ok('كل تبويبات اللوحة وتصفياتها',a2.run("['sub','proofs','late','pays','exp','mem'].map(k=>{ui.fund=k;return V.fund().includes('class=\"on\"')}).every(Boolean)&&(ui.fund='sub',ui.fst='partial',V.fund().includes('مشترك لوحة'))&&(ui.fst='paid',!V.fund().includes('مشترك لوحة'))&&(A.clr('fst'),ui.fnq='0590000099',V.fund().includes('مشترك لوحة')&&!V.fund().includes('جماعي ثان'))&&(ui.fnq='',ui.fmt='bank',V.fund().includes('جماعي ثان')&&!V.fund().includes('مشترك لوحة'))&&(ui.fmt='',true)"));
a2.run("A.lateCp();A.fundSum();A.fdebt('"+nid+"')");ok('الكشف والتقرير والمطالبة',a2.run("CP.includes('مشترك لوحة')&&CP.includes('130 ₪')&&SH.includes('جماعي ثان')&&SH.includes('باقي 60')&&WA[0]==='0590000099'&&WA[1].includes('130 ₪')"),a2.run("CP+SH+WA"));
a2.run("A.fwa('"+nid+":')");ok('تذكير وسند واتساب ورابط البوابة',a2.run("WA[1].includes('60 ₪')&&(A.fwa(':'+JP.id),WA[1].includes('40 ₪'))&&(A.finv(),SH.includes('https://'))&&(A.fmv('-1'),ui.fm===addM(thisM(),-1))&&(A.fmv('1'),true)"));
a2.run("A.fset();F.save({fund:'صندوق تجربة',treasurer:'أمين تجربة'});A.fdel('"+nid+"')");await a2.sync();await fp.sync();ok('الإعدادات وإيقاف الاشتراك تصل للأجهزة',fp.run("db.settings.fund+db.settings.treasurer+(P('"+nid+"').fund.to===thisM())")==='صندوق تجربةأمين تجربةtrue');
await a2.do("db.people.push({id:'bd',name:'بلا دفعات',family:true});A.member('');F.save({pid:'bd',phone:'',note:'',fee:10,from:thisM(),open:0});A.fdel(db.people.find(p=>p.name==='بلا دفعات').id)");await fp.sync();ok('حذف مشترك بلا دفعات يبقي اسمه',fp.run("(p=>!!p&&!p.fund)(db.people.find(p=>p.name==='بلا دفعات'))"));
a2.run("A.fport();F.save({...F.v,pid:'g2',month:thisM(),amt:5,acc:'cash'})");await a2.sync();await fp.sync();ok('أمين الصندوق يرفع إشعاراً عن مشترك',fp.run("proofs().some(q=>q.pid==='g2'&&q.acc==='cash'&&q.amt===5)"));
// المدير يحذف المستخدمين
const ids=async p=>mid(p),gid=await ids('0590000082'),ex=async i=>(await B.pg.query('select (select count(*) from auth.users where id=$1)::int+(select count(*) from app_members where user_id=$1)::int n',[i])).rows[0].n;
const noDel=(await rpc(tk(g2),'app_team_del',{p_user:gid}))[1]?.message+(await rpc(tk(fp),'app_team_del',{p_user:gid}))[1]?.message;ok('غير المدير لا يحذف مستخدماً',noDel==='NOT_ADMINNOT_ADMIN'&&await ex(gid)===2,noDel);
const meId=a2.run('me.id');ok('المدير لا يحذف نفسه',/SELF/.test((await rpc(tokA(),'app_team_del',{p_user:meId}))[1]?.message)&&await ex(meId)===2);
await tm();const dh=a2.run('Cloud.usersHTML()');ok('زر الحذف لكل مستخدم إلا الحساب الحالي',dh.includes('data-a="cDel" data-x="'+gid)&&!dh.includes('data-a="cDel" data-x="'+meId));
const n0t=a2.run("db.tx.filter(t=>t.pid==='g2').length");a2.run("ask=(a,b,c,f)=>{globalThis.GO=f()};A.cDel('"+gid+"')");await a2.run('GO');await g2.sync();await a2.sync();
ok('حذف المستخدم يلغي دخوله ويمسح جهازه وتبقى سجلاته',await ex(gid)===0&&g2.run('me')===null&&a2.run("!!P('g2')&&db.tx.filter(t=>t.pid==='g2').length")===n0t&&n0t>0,JSON.stringify([...a2.log].slice(-3)));
ok('المحذوف لا يدخل بكلمته',(await newAcc(['0590000082','123456789'])).run('me')===null);await tm();
const g3=await newAcc(await cd('g2:h'));ok('يمكن إنشاء حساب جديد له بعد الحذف',g3.run('me?.link?.pid')==='g2');
// المشترك من سجل العائلة فقط
await a2.do("mutate('x',()=>{db.people.push({id:'kh',name:'خميس تجربة',phone:'0590000095',fund:{from:thisM(),fees:[{from:thisM(),v:5}]}},{id:'nf',name:'زبون بسطة'},{id:'fy',name:'فرد مسجل',family:true})})");
ok('لا يُقبل مشترك خارج سجل العائلة',a2.run("A.member('');[!!F.check({pid:'nf'}),!!F.check({pid:'new:غريب'}),!!F.check({pid:null}),!!F.check({pid:'g2'}),F.check({pid:'fy'})].join()")==='true,true,true,true,'&&a2.run("F.fields[0].fam")===1);
ok('البحث يعرض أهل السجل ويوجّه لإضافة غيرهم',a2.run("famSug('فرد مسجل').includes('data-pick=\"fy\"')&&!famSug('').includes('nf')&&/famAdd\" data-x=\"nf/.test(famSug('زبون'))&&!/data-pick/.test(famSug('زبون'))&&/famNew/.test(famSug('اسم جديد'))&&!/data-pick/.test(famSug('اسم جديد'))"));
const mv0=a2.run("ui.fund='mem';V.fund()");a2.run("A.famAdd('kh')");const fk=a2.run("F.v.family");await a2.do("F.save({...F.v,sts:'متزوج'})");await tm();
ok('المشترك القديم يُضاف للسجل فيظهر في إنشاء الحسابات',/famAdd" data-x="kh"/.test(mv0)&&fk===true&&a2.run("P('kh').family===true&&!!P('kh').fund&&!V.fund().includes('data-x=\"kh\">إضافته')")&&a2.run('Cloud.usersHTML()').includes('data-x="kh:h"'));
fp.run("form=o=>{globalThis.F2=o};A.member('')");ok('من لا يرى السجل لا يضيف مشتركاً',fp.run("typeof F2")==='undefined');
// من سجل العائلة إلى الصندوق
await a2.do("mutate('x',()=>{for(const i of[1,2,3])db.people.push({id:'mf'+i,name:'محدد '+i,phone:'059000010'+i,family:true});db.people.push({id:'mx',name:'خارج السجل'})})");
a2.run("ui.fq='';ui.sel=new Set(['mf1','mf2','kh','mx']);form=o=>{globalThis.F=o}");const fv=a2.run('V.family()');
ok('زر الصندوق لكل اسم وللمحددين',fv.includes('إضافة للصندوق (2)')&&fv.includes('data-a="addF" data-x="mf1"')&&/data-a="member" data-x="kh"/.test(fv));
await a2.do("A.addF('');F.save({fee:30,from:thisM()})");await fp.sync();
ok('إضافة عدة أشخاص دفعة واحدة تصل للأجهزة',fp.run("['mf1','mf2','mf3','mx'].map(i=>P(i)?.fund?.fees?.[0].v||0).join()")==='30,30,0,0'&&a2.run("ui.sel.size+','+P('kh').fund.fees[0].v")==='0,5',fp.run("['mf1','mf2','mf3','mx'].map(i=>P(i)?.fund?.fees?.[0].v||0).join()"));
await a2.do("A.addF('mf3');globalThis.PH=F.v.pid+F.v.phone;F.save({...F.v,fee:40})");ok('إضافة شخص واحد باسمه ورقمه جاهزين',a2.run("PH+P('mf3').fund.fees[0].v")==='mf3059000010340');
a2.run("ui.fund='sub';ui.fnq='محدد';ui.fst='';V.fund()");ok('بحث الصندوق منفصل عن بحث السجل',a2.run("V.family().includes('جماعي أول')&&!V.fund().includes('جماعي ثان')&&(ui.fnq='',true)"));
ok('من لا يملك صلاحية الصندوق لا يرى الزر',a2.run("(()=>{const m=me;me={...me,admin:false,perms:{family:true}};try{return!V.family().includes('addF')}finally{me=m}})()"));
// المساعدات
{const Q=x=>a2.run('JSON.stringify('+x+')'),fm2=await join('famonly',{family:true}),yr=n=>(new Date().getFullYear()-n)+'-01-01';
a2.run("ask=(a,b,c,f)=>f();form=o=>{globalThis.F=o};ui.sel=new Set()");
await a2.do("mutate('x',()=>{db.people.push({id:'h1',name:'مساعدة خيمة',family:true,members:4,notes:'متزوج',region:'غزة'},{id:'h2',name:'مساعدة شهيد',family:true,members:5,notes:'زوجة شهيد',region:'غزة',deps:[{name:'طفل',rel:'ابن',birth:'"+yr(8)+"'},{name:'كبير',rel:'ابن',birth:'"+yr(30)+"'},{name:'جد',rel:'أب',birth:'"+yr(75)+"'}]},{id:'h3',name:'مساعدة ملك',family:true,members:2,notes:'متزوج',region:'غزة'},{id:'h4',name:'مساعدة مطلقة',family:true,members:1,notes:'مطلق',region:'غزة'})})");
a2.run("personForm(P('h1'))");await a2.do("F.save({...F.v,hs:'tent',nd:['preg','dis'],kn:'2',on:''})");await a2.do("personForm(P('h3'));F.save({...F.v,hs:'own'})");
ok('المسكن والحالات تُحفظ وتبقى بعد تعديل آخر',(a2.run("personForm(P('h1'));F.save({...F.v,birth:'1990-01-01'})"),Q("(m=>[m.hs,m.nd,m.kn,m.birth])(metaOf(P('h1')))"))==='["tent",["preg","dis"],2,"1990-01-01"]',Q("metaOf(P('h1'))"));
const inf=i=>Q("(x=>[x.kids,x.old,x.pts,Object.keys(x.c).filter(k=>x.c[k]).join()])(aidInfo(P('"+i+"')))");
ok('حساب الاحتياج: أطفال ومسنون وأيتام وأبناء شهداء',inf('h2')==='[1,1,49,"kid,old,orph,mwife,mson"]'&&inf('h1')==='[2,0,43,"kid,preg,spec"]'&&inf('h3')==='[0,0,14,""]'&&inf('h4')==='[0,0,17,"div"]',inf('h1')+inf('h2')+inf('h3')+inf('h4'));
const nl=(s)=>a2.run("ui.nq='مساعدة';ui.nc=new Set();ui.nh=ui.nr=ui.nl=ui.ns=ui.aidTo='';"+s+";needList().map(x=>x.p.id).join()");
ok('الترتيب والتصفية بالفئة والمسكن',nl('')==='h2,h1,h4,h3'&&nl("ui.nc.add('preg');ui.nc.add('div')")==='h1,h4'&&nl("ui.nh='tent'")==='h1'&&nl("ui.nh='?'")==='h2,h4'&&nl("ui.ns='mem'")==='h2,h1,h3,h4',nl(''));
nl('');a2.run("ui.fam='need';ui.topn='2';V.family();A.needTop()");await a2.do("A.aidAdd();F.fields[0].k==='t'&&F.save({t:'+'});F.save({...F.v,name:'طرود <b>تجربة',val:120,qty:5})");
const AI=a2.run('ui.aid');await fm2.sync();
ok('توزيع جديد بأول المستحقين يصل للجهاز الآخر',fm2.run("db.aids.length+':'+db.aidr.map(r=>r.pid+r.st).sort().join()")==='1:h1wait,h2wait',fm2.run("db.aids.length+':'+db.aidr.map(r=>r.pid+r.st).sort().join()"));
a2.run("ui.aidTo=ui.aid;ui.sel=new Set(['h1','h3'])");await a2.do("A.aidAdd()");ok('الأسرة لا تتكرر في نفس التوزيع',a2.run('db.aidr.length')===3);
const rid=i=>'ar_'+AI+'_'+i;await fm2.sync();fm2.run("form=o=>{globalThis.F=o};ask=(a,b,c,f)=>f();ui.aid='"+AI+"'");
await fm2.do("A.aidGive('"+rid('h1')+"')");await a2.do("A.aidR('"+rid('h2')+"');F.save({...F.v,rt:'9:05',to:'أخوه',val:100})");await fm2.sync();await a2.sync();
ok('الاستلام من جهازين بالوقت والقيمة والمستلم',Q("['h1','h2','h3'].map(i=>{const r=db.aidr.find(r=>r.pid===i);return[r.st,aidVal(r),r.rd===today(),r.rt?.length,r.to||'']})")==='[["ok",120,true,5,""],["ok",100,true,5,"أخوه"],["wait",120,false,null,""]]',Q('db.aidr'));
const av=a2.run("ui.fam='aid';ui.as='';ui.aq='';ui.aid='"+AI+"';V.family()"),aw2=a2.run("ui.as='wait';V.family()");
ok('كشف المستلم وغير المستلم',av.includes('طرود &lt;b&gt;تجربة')&&!av.includes('<b>تجربة')&&!aw2.includes('مساعدة خيمة')&&aw2.includes('مساعدة ملك')&&a2.run("ui.as='';aidRows(aidOf(ui.aid)).length")===4);
await fm2.do("mutate('x',()=>{const r=db.aidr.find(r=>r.pid==='h2');r.val=1})");await a2.sync();ok('لا يغيّر استلاماً سجله غيره دون صلاحية',a2.run("aidVal(db.aidr.find(r=>r.pid==='h2'))")===100&&fm2.run("aidVal(db.aidr.find(r=>r.pid==='h2'))")===100&&!fm2.run("canUn(db.aidr.find(r=>r.pid==='h2'))"));
await fm2.do("A.aidUn('"+rid('h1')+"')");await a2.sync();ok('من سلّم يستطيع إلغاء الاستلام فوراً',a2.run("db.aidr.find(r=>r.pid==='h1').st")==='wait');await fm2.do("A.aidGive('"+rid('h1')+"')");
await fm2.do("A.aidRm('"+rid('h3')+"')");await a2.sync();ok('إزالة غير المستلم من التوزيع',a2.run("db.aidr.length")===2);await a2.do("ui.aidTo=ui.aid;ui.sel=new Set(['h3']);A.aidAdd()");await fm2.sync();ok('إعادة إضافته بعد الإزالة',fm2.run("db.aidr.some(r=>r.pid==='h3')"));
ok('من استلم ينزل ترتيبه وتصفية من لم يستلم',nl("ui.nl='never'")==='h4,h3'&&a2.run("aidInfo(P('h2')).pts")===39,nl("ui.nl='never'"));
await b.sync();ok('من لا يملك السجل لا يرى المساعدات',b.run('db.aids.length+db.aidr.length')===0);
const bad=(await rpc(tk(fm2),'app_push',{p:[{c:'aidr',id:'zz',base:0,d:{id:'zz',aid:AI,pid:'h4',st:'x'}},{c:'aidr',id:'z2',base:0,d:{id:'z2',aid:AI,st:'ok'}}]}))[1].map(x=>x.s).join();ok('الخادم يرفض سجل استلام ناقصاً',bad==='denied,denied',bad);
ok('سجل المساعدات في صفحة الشخص',a2.run("V.person('h2')").includes('المساعدات المستلمة (1)')&&a2.run("V.person('h1')").includes('خيمة'));
a2.run("personForm(P('h2'));globalThis.TT=[];(F.del||(()=>{}))()");await a2.sync();ok('لا يُحذف من استلم مساعدة',a2.run("!!P('h2')"));
await a2.do("A.merge();F.save({a:'h3',b:'h1'})");await fm2.sync();ok('دمج السجلات يبقي الاستلام والمسكن دون تكرار',fm2.run("db.aidr.filter(r=>r.pid==='h3').map(r=>r.st).join()+db.aidr.length+metaOf(P('h3')).hs+metaOf(P('h3')).nd.length")==='ok2own2',fm2.run("JSON.stringify([db.aidr,metaOf(P('h3'))])"));
a2.run("ui.sel=new Set(['h4','h2'])");await a2.do("A.needH();F.save({hs:'host',nd:['sick']})");ok('تحديد المسكن لعدة أسر',Q("['h4','h2'].map(i=>metaOf(P(i)).hs+metaOf(P(i)).nd)")==='["hostsick","hostsick"]');
await a2.do("A.aidW();F.save({...F.v,div:50})");ok('تعديل نقاط الأولوية',nl('')[1]==='4',nl(''));
a2.run("globalThis.R5=famRows([P('h4')]).map(r=>r.map(String));globalThis.RS2=readSheet;readSheet=async()=>R5;globalThis.UI2=useImport;useImport=x=>{globalThis.IM5=x}");await a2.run("xlFile({name:'x.xlsx'})");ok('المسكن والحالات في ملف إكسل والاستيراد',Q('(f=>[f.hs,f.nd])(IM5[0][1][0])')==='["host",["sick"]]',Q('IM5'));a2.run('readSheet=RS2;useImport=UI2');
for(const x of['needX','aidX'])a2.run("save=()=>{};A."+x+"('"+AI+"')");a2.run("A.aidDoc('"+AI+"')");
await a2.do("A.aidDel('"+AI+"')");await fm2.sync();ok('حذف التوزيع يحذف سجلاته',fm2.run('db.aids.length+db.aidr.length')===0);a2.run("ui.fam='reg'");
}
ok('شعار كل مستند حسب نشاطه',a2.run("[bookLogo('rent'),bookLogo('fund'),bookLogo('stall'),docLogo({}),docLogo({lg:''})].join()")==='re,,co,co,');
a2.run("LOGOS={co:'C',re:'R'}");ok('الشعار في الفاتورة وليس في سند الصندوق',a2.run("rollHTML({title:'فاتورة مبيعات',meta:[]}).includes('src=\"C\"')&&!rollHTML({lg:'',title:'سند قبض',meta:[]}).includes('<img')&&V.rent().includes('src=\"R\"')"));
ok('الدعاء الافتراضي الجديد',a2.run("blank().settings.dua.includes('الحاج احمد حسن أبو هاني')"));
await a2.do("db.settings.dua=DUA0;persist()");await a2.do("render();persist()");ok('الدعاء القديم المحفوظ يُستبدل ويصل للخادم',a2.run("db.settings.dua===DUA")&&(await B.pg.query("select data->>'dua' d from app_records where coll='settings'")).rows[0].d.includes('احمد حسن'));
a2.run("db.settings.dua='نص خاص';render()");ok('النص الخاص لا يتغير',a2.run("db.settings.dua")==='نص خاص');a2.run("db.settings.dua=DUA");
{/* العقارات: وحدات وعقود وتجديد وإخلاء */
const R=x=>a2.run('(()=>{'+x+'})()');
ok('نهاية العقد باليوم',R("return [lEnd({sd:'2027-03-15',months:12}),lEnd({sd:'2027-01-01',months:12}),lEnd({sd:'2027-01-31',months:1}),lEnd({sd:'2028-02-29',months:12}),lEnd({start:'2027-01',months:0})].join()")==='2028-03-14,2027-12-31,2027-02-28,2029-02-28,');
R("globalThis.keep=[JSON.stringify(db),form,modal,P];globalThis.FM=null;form=o=>{FM=o};A.build('');FM.save({name:'عمارة الاختبار',address:'غزة',plot:'11',block:'22'});const b=db.buildings.at(-1);globalThis.BB=b.id;A.unit(b.id);FM.save({type:'شقة',name:'1، 2,3',floor:'الأول',dir:'الشمالي',rent:500})");
ok('إضافة عدة وحدات مرة واحدة',R("return db.buildings.at(-1).units.map(uLabel).join()")==='شقة 1,شقة 2,شقة 3');
R("const sd=addM(thisM(),-1)+'-01',u=db.buildings.at(-1).units[0];A.lease('new:'+BB+':'+u.id);const v={...FM.v,pid:'new:مستأجر <b>س</b>',nid:'912345678',ph:'0599111222',sd,day:1,months:2,rent:500,adv:500,advm:1,acc:'cash',dep:200,xt:'شرط خاص',lname:'ممثل',w1:'شاهد أول',w2:'شاهد ثانٍ',law:'محامي الاختبار',lawn:'7788'};globalThis.V0=FM.v.rent;const C=cashOf({book:'rent'}).ILS||0;FM.save(v);globalThis.LL=db.leases.at(-1).id;globalThis.DC=(cashOf({book:'rent'}).ILS||0)-C");
ok('إيجار الوحدة يُعبأ وحده',a2.run('V0')===500);
ok('المقبوض عند التوقيع يدخل الحساب والتأمين لا يدخل',a2.run('DC')===500&&R("return lDue(db.leases.at(-1)).ILS")===500,R("return JSON.stringify(lDue(db.leases.at(-1)))"));
ok('الوحدة مؤجرة والباقي فارغ',R("const b=db.buildings.at(-1);return b.units.map(u=>uLease(b,u)?1:0).join('')")==='100');
ok('العقد يظهر في قائمة التجديد',R("return endSoon().some(l=>l.id===LL)"));
const h=R("return leaseHTML(db.leases.at(-1))");ok('العقد المطبوع معبأ وآمن',['912345678','شقة 1','الشمالي','عمارة الاختبار'.slice(6),'خمس','شرط خاص','شاهد أول','شاهد ثانٍ','محامي الاختبار','7788','شقة للسكن العائلي','التأمين','شهران'].every(x=>h.includes(x))&&!h.includes('<b>س</b>')&&!h.includes('{')&&!h.includes('undefined')&&!h.includes('NaN'));
const e0=R("return leaseHTML({})");ok('النموذج الفارغ منقط وكامل البنود',e0.includes('شقة للسكن العائلي / حاصل تجاري')&&(e0.match(/<li>/g)||[]).length===12&&!/undefined|NaN|\{/.test(e0));
R("A.lease('ren:'+LL);globalThis.RV=FM.v;FM.save({...FM.v,acc:'no'})");
ok('التجديد يبدأ من اليوم التالي وينقل البيانات',R("const o=db.leases.find(l=>l.id===LL),n=db.leases.at(-1);return RV.sd===nextDay(lEnd(o))&&RV.law==='محامي الاختبار'&&RV.lawn==='7788'&&!RV.w1&&n.nid==='912345678'&&o.ren===n.id&&n.uid===o.uid&&!endSoon().includes(o)"));
ok('الإيجار لا يُحسب مرتين بعد التجديد',R("return settle(db.leases.at(-1).pid,'rent','us',addM(thisM(),1)).rows.filter(r=>r.c.month).length")===3);
R("A.leaseO(db.leases.at(-1).id);FM.save({date:addM(thisM(),2)+'-10',dback:true})");
ok('الإخلاء يفرّغ الوحدة ويرجع التأمين',R("const b=db.buildings.at(-1),l=db.leases.at(-1);return !uLease(b,b.units[0])&&l.ended===addM(thisM(),2)&&!!l.depb"));
ok('عقد قديم بلا وحدة يُطابق بالاسم',R("const b=db.buildings.at(-1);db.leases.push({id:'old1',pid:db.leases.at(-1).pid,bid:b.id,unit:'2',cur:'ILS',start:thisM(),months:12,day:1,rents:[{from:thisM(),v:300}]});return uLease(b,b.units[1])?.id==='old1'"));
R("A.build('');FM.save({name:'عقار العدد',nf:3,ns:2});globalThis.CB=db.buildings.at(-1)");
ok('عدد الشقق والحواصل ينشئ الوحدات',R("return CB.units.map(uLabel).join()")==='شقة 1,شقة 2,شقة 3,حاصل 1,حاصل 2');
R("db.leases.push({id:'cn1',pid:db.people[0].id,bid:CB.id,unit:'1',cur:'ILS',start:thisM(),months:12,day:1,rents:[{from:thisM(),v:300}]});CB.units.find(u=>u.name==='2').name='5';A.build(CB.id);globalThis.CK=[FM.v.nf,FM.v.ns,FM.check({nf:2,ns:2}),FM.check({nf:3.5,ns:2}),FM.check({nf:4,ns:2,from:today()})];FM.save({name:'عقار العدد',nf:4,ns:2})");
ok('زيادة العدد تكمل الناقص، والتقليل لا يحذف',R("return CK[0]===3&&CK[1]===2&&!!CK[2]&&!!CK[3]&&!CK[4]&&CB.units.filter(u=>u.type==='شقة').map(u=>u.name).join()==='1,5,3,2'"),R("return JSON.stringify([CK,CB.units])"));
ok('الفارغ والمؤجر لكل نوع بلا تكرار',R("const x=uStat([CB]);return JSON.stringify([x.all,x.on,x.t['شقة'],x.t['حاصل']])")==='[6,1,{"all":4,"on":1},{"all":2,"on":0}]');
ok('تصفية الفارغ',R("ui.rent='build';ui.rentF='off';const a=V.rent();ui.rentF='on';const b=V.rent();ui.rentF='all';return a.includes('حاصل 2')&&!b.includes('حاصل 2')&&b.includes('شقة 1')"));
/* الملكية والصندوقان */
R("db.tx=db.tx.filter(t=>t.book!=='rent');db.leases=[];db.buildings=[];A.build('');globalThis.C1=FM.check({own:'mg',c:10,f:60,s:50});FM.save({name:'ملك شهد',nf:1,own:'sh'});A.build('');FM.save({name:'ملك الغير',nf:2,own:'mg',opid:'new:مالك أصلي',c:10,f:30,s:20,e1:'new:موظف متابعة',e2:null});globalThis.SB=db.buildings[0];globalThis.OB=db.buildings[1];const L=(id,b,i,p,cur='ILS')=>db.leases.push({id,pid:getPerson(p).id,bid:b.id,uid:b.units[i].id,unit:b.units[i].name,cur,rents:[{from:addM(thisM(),-1),v:1000}],start:addM(thisM(),-1),sd:addM(thisM(),-1)+'-01',months:12,day:1});L('s1',SB,0,'مستأجر أ');L('o1',OB,0,'مستأجر أ');L('o2',OB,1,'مستأجر ب','USD');globalThis.PA=db.leases[0].pid;globalThis.PB=db.leases[2].pid;IX=null");
const bal2="JSON.stringify((F=>[F.sh,F.co])(rentFunds()))",inv=()=>R("const F=rentFunds(),a=cashOf({book:'rent'});return Object.keys({...a,...F.sh,...F.co}).every(c=>Math.abs((F.sh[c]||0)+(F.co[c]||0)-(a[c]||0))<.005)");
ok('نسب الموظفين لا تتجاوز العمولة',a2.run('!!C1'));
R("addTx({dir:'in',cat:'receipt',book:'rent',pid:PA,lid:'s1',amt:1000});addTx({dir:'in',cat:'receipt',book:'rent',pid:PA,lid:'o1',amt:1000});addTx({dir:'in',cat:'receipt',book:'rent',pid:PB,amt:333.33,cur:'USD'});IX=null");
ok('ملك شهد كامل للشركة، وملك الغير يُقسم',R('return '+bal2)==='[{"ILS":1050,"USD":16.66},{"ILS":950,"USD":316.67}]'&&inv(),R('return '+bal2));
ok('حق المالك ونصيب الموظف',R("const F=rentFunds(),o=OB.terms[0];return F.own[o.pid].left.ILS===900&&F.emp['f:'+o.e1].left.ILS===30&&F.emp['s:'].left.ILS===20"));
ok('دفعة العقد تسدد عقدها فقط',R("return lDue(db.leases[0]).ILS===1000&&lDue(db.leases[1]).ILS===1000"));
R("addTx({dir:'in',cat:'receipt',book:'rent',pid:PA,lid:'o1',amt:500,acc:'bank'});addTx({dir:'in',cat:'receipt',book:'rent',pid:PA,lid:'o1',amt:100,acc:'none'});IX=null");
ok('الحوالة المعلقة والخصم لا يدخلان الصندوقين',R("const F=rentFunds();return F.co.ILS===950&&F.sh.ILS===1050")&&inv());
R("outForm('own_pay',OB.terms[0].pid);globalThis.C2=FM.check({...FM.v,amt:901});FM.save({...FM.v,amt:400,cur:'ILS'})");
ok('التسليم للمالك ينقص حقه فقط',a2.run('!!C2')&&R("const F=rentFunds();return F.own[OB.terms[0].pid].left.ILS===500&&F.sh.ILS===1050&&F.co.ILS===550")&&inv());
R("globalThis.OT=db.tx.find(t=>t.cat==='own_pay');globalThis.NT=db.tx.length;A.outL('own:'+OT.pid);globalThis.C5=[FM.v.amt,FM.check({...FM.v,amt:901}),FM.check({...FM.v,amt:900})];FM.save({...FM.v,amt:150})");
ok('تعديل المسلّم للمالك يرجع الفرق لحقه',R("const F=rentFunds();return C5[0]===400&&!!C5[1]&&!C5[2]&&db.tx.length===NT&&OT.amt===150&&F.own[OT.pid].left.ILS===750&&F.sh.ILS===1050")&&inv());
R("A.outE(OT.id);FM.save({...FM.v,amt:400})");ok('إرجاع التعديل',R("return rentFunds().own[OT.pid].left.ILS===500"));
R("outForm('emp_pay',null,'s');FM.save({...FM.v,amt:20,cur:'ILS'})");ok('صرف نصيب الموظف',R("return rentFunds().emp['s:'].left.ILS===0")&&inv());
R("A.build(OB.id);globalThis.FV=FM.v;FM.save({...FM.v,c:20,f:5,s:5,from:nextDay(today())})");
ok('تغيير النسب لا يغير الماضي',R("return OB.terms.length===2&&rentFunds().own[OB.terms[0].pid].due.ILS===900&&FV.c===10&&bTerm(OB,nextDay(today())).c===20")&&inv());
R("A.build(OB.id);FM.save({...FM.v})");ok('حفظ بلا تغيير لا يضيف اتفاقاً',R("return OB.terms.length")===2);
R("addTx({dir:'out',cat:'expense',book:'rent',amt:50,note:'صيانة'})");ok('المصروف من صندوق شهد',R("return rentFunds().sh.ILS===1000")&&inv());
ok('من دفع ومن لم يدفع',R("return monthRows(addM(thisM(),-1)).map(r=>r.l.id+r.st).sort().join()")==='o1ok,o2part,s1ok'&&R("return monthRows(thisM()).find(r=>r.l.id==='s1').st")!=='ok',R("return JSON.stringify([-1,0].map(k=>monthRows(addM(thisM(),k)).map(r=>r.l.id+r.st)))"));
ok('كشف المالك',R("let D;const k=docModal;docModal=d=>{D=d};ownStmt(OB.terms[0].pid);docModal=k;return D.rows.length===3&&D.total[1].includes('500')"),R("let D;const k=docModal;docModal=d=>{D=d};ownStmt(OB.terms[0].pid);docModal=k;return JSON.stringify([D.rows,D.total])"));
ok('المالك محمي من الحذف',R("return inTerms(OB.terms[0].pid)&&inTerms(OB.terms[0].e1)&&!inTerms(PA)"));
for(const v of['sh','mg',''])for(const p of['pay','fund','build'])try{R("ui.rentO='"+v+"';ui.rent='"+p+"';V.rent();V.reports()")}catch(x){ok('عرض '+p+v,false,x.message)}
/* وحدات مختلفة الملكية في عقار واحد */
R("globalThis.TB=[db.leases,db.tx];db.leases=[];db.tx=[];db.buildings.push({id:'mx',name:'مشترك',units:[1,2,3,4].map(i=>({id:'m'+i,type:'شقة',name:String(i)}))});for(const i of[1,2,3])db.leases.push({id:'k'+i,pid:PB,bid:'mx',uid:i<3?'m'+i:'',unit:String(i),cur:'ILS',rents:[{from:thisM(),v:1000}],start:thisM(),sd:thisM()+'-01',months:12,day:1});addTx({dir:'in',cat:'receipt',book:'rent',pid:PB,lid:'k3',amt:1000});A.ownU('mx');globalThis.C3=[FM.check({...FM.v}),FM.check({...FM.v,us:['m2'],c:5,f:60,s:50}),FM.check({...FM.v,us:['m2'],c:5})];FM.save({...FM.v,us:['m2','m3'],opid:'new:مالك ثان',c:10,f:20,s:20,from:nextDay(today())});for(const i of[1,2])addTx({dir:'in',cat:'receipt',book:'rent',pid:PB,lid:'k'+i,amt:1000});IX=null;globalThis.MX=db.buildings.find(b=>b.id==='mx')");
ok('اختيار الوحدات والنسب مطلوب',R("return !!C3[0]&&!!C3[1]&&!C3[2]"));
ok('وحدات شهد والمالك في نفس العقار',R("const F=rentFunds();return F.shRent.ILS===2000&&F.shCom.ILS===60&&F.co.ILS===940&&F.sh.ILS===2060")&&inv(),R("return JSON.stringify(rentFunds())"));
ok('المقبوض قبل التاريخ لا يتغير وما بعده يُقسم',R("const t={...db.tx.find(t=>t.lid==='k3'),date:nextDay(today())};return rentSplit(t).net===900&&!rentSplit(db.tx.find(t=>t.lid==='k3')).mg"));
ok('مجموعات الملكية',R("return ownGrp(MX).length===2&&isMg(MX,MX.units[1])&&!isMg(MX,MX.units[0])&&inTerms(uTerm(MX,MX.units[1]).pid)"));
R("ui.rentO='mg';ui.rent='pay'");ok('التصفية حسب ملكية الوحدة',R("return monthRows(thisM()).filter(r=>okOwn(r.b,r.u)).map(r=>r.l.id).join()")==='k2');
for(const v of['sh','mg',''])for(const p of['pay','fund','build'])try{R("ui.rentO='"+v+"';ui.rent='"+p+"';V.rent();V.reports()")}catch(x){ok('عرض مشترك '+p+v,false,x.message)}
R("A.build('mx');FM.save({...FM.v,own:'mg',opid:uTerm(MX,MX.units[1]).pid,c:50})");ok('الوحدة الخاصة لا تتأثر بتغيير العقار',R("return uTerm(MX,MX.units[1]).c===10&&uTerm(MX,MX.units[3]).c===50"));
R("[db.leases,db.tx]=TB;db.buildings=db.buildings.filter(b=>b.id!=='mx');IX=null");
/* عمولة بقيمة ثابتة */
R("globalThis.TB=[db.leases,db.tx];db.tx=[];db.buildings.push({id:'fx',name:'ثابت',units:[{id:'x1',type:'شقة',name:'1'}]});db.leases=[{id:'q1',pid:PB,bid:'fx',uid:'x1',unit:'1',cur:'ILS',rents:[{from:thisM(),v:1000}],start:thisM(),sd:thisM()+'-01',months:12,day:1}];A.ownU('fx');const w={...FM.v,us:['x1'],opid:'new:مالك ثابت',cm:'v',sm:'v'};globalThis.C4=[FM.check({...w,cv:200,fv:150,sv:60}),FM.check({...w,cv:1200}),FM.check({...w,cv:200,fv:50,sv:30})];FM.save({...w,cv:200,fv:50,sv:30});globalThis.FX=db.buildings.find(b=>b.id==='fx');for(const a of[1000,500,3000])addTx({dir:'in',cat:'receipt',book:'rent',pid:PB,lid:'q1',amt:a});IX=null;globalThis.SP=db.tx.map(rentSplit).map(x=>[x.net,x.c,x.f,x.s,x.sh].join())");
ok('فحص القيمة الثابتة',R("return !!C4[0]&&C4[1].includes('الشهري')&&!C4[2]"),R("return C4.join('|')"));
ok('القيمة الثابتة لشهر وجزء وعدة أشهر',R("return SP.join(' ')")==='800,200,50,30,120 400,100,25,15,60 2400,600,150,90,360'&&inv(),R("return SP.join(' ')"));
ok('القيمة الثابتة تُعرض وتُعدّل',R("ui.rentO='';ui.rent='build';const o=ownVal(uTerm(FX,FX.units[0]));return V.rent().includes('عن كل شهر')&&!V.rent().includes('undefined')&&o.cm==='v'&&o.cv===200&&o.c===''"));
R("[db.leases,db.tx]=TB;db.buildings=db.buildings.filter(b=>b.id!=='fx');IX=null");
/* نصيب الموظفين من العمولة */
R("globalThis.sj=(a,t,r)=>{const x=splitAmt(a,t,r);return[x.net,x.c,x.f,x.s,x.sh].join()}");
ok('مثال المستخدم: 20% من 1000 ثم 30% و30%',R("return sj(1000,{c:20,w:'p',f:30,s:30},1000)")==='800,200,60,60,80');
ok('عمولة نسبة ونصيب ثابت',R("return sj(500,{c:20,w:'v',f:50,s:30},1000)+' '+sj(1000,{c:5,w:'v',f:50,s:30},1000)")==='400,100,25,15,60 950,50,31.25,18.75,0',R("return sj(500,{c:20,w:'v',f:50,s:30},1000)+' '+sj(1000,{c:5,w:'v',f:50,s:30},1000)"));
ok('عمولة ثابتة ونصيب نسبة',R("return sj(2000,{m:'v',c:200,w:'p',f:30,s:30},1000)")==='1600,400,120,120,160');
ok('الاتفاق المحفوظ سابقاً يبقى بنفس المبالغ',R("return sj(1000,{c:10,f:3,s:2},1000)+' '+sj(1000,{m:'v',c:200,f:50,s:30},1000)")==='900,100,30,20,50 800,200,50,30,120');
ok('الموظفان يأخذان العمولة كلها بلا سالب',R("return [33.33,0.05,777.77].every(a=>{const x=splitAmt(a,{c:15,w:'p',f:50,s:50},a);return x.sh>=0&&Math.abs(x.net+x.f+x.s+x.sh-a)<.001})"));
/* عقد انتهى وعليه مبالغ */
R("globalThis.TB=[db.leases,db.tx];db.tx=[];const a=addM(thisM(),-6);const L=(id,p,x)=>({id,pid:p,bid:SB.id,uid:'',unit:id,cur:'ILS',rents:[{from:a,v:1000}],start:a,sd:a+'-01',months:3,day:1,...x});db.leases=[L('w1',PA,{}),L('w2',PB,{ended:addM(a,1),out:addM(a,1)+'-28'}),L('w3',PA,{months:12}),L('w4',PB,{})];addTx({dir:'in',cat:'receipt',book:'rent',pid:PB,lid:'w4',amt:3000});addTx({dir:'in',cat:'receipt',book:'rent',pid:PA,lid:'w1',amt:500});IX=null;ui.rentO='';ui.pb=ui.pt=ui.pq='';ui.rent='pay';ui.payF='old'");
ok('المنتهي عقده وعليه يظهر وحده بمبلغه',R("return endOwe().map(l=>l.id+lDue(l).ILS).sort().join()")==='w12500,w22000',R("return endOwe().map(l=>l.id+JSON.stringify(lDue(l))).join()"));
ok('قائمة المنتهي عقده وعليه',R("const h=V.rent();return h.includes('4,500')&&h.includes('data-a=\"payO\"')&&!h.includes('undefined')"));
R("A.payO('w1');globalThis.PO=FM.v;addTx({dir:'in',cat:'receipt',book:'rent',pid:PA,lid:'w1',amt:2500});IX=null");ok('القبض يسدد العقد المنتهي فيختفي',R("return PO.amt===2500&&PO.lid==='w1'&&endOwe().map(l=>l.id).join()==='w2'"));
R("ui.rent='end';V.rent();ui.payF='all';[db.leases,db.tx]=TB;IX=null");
/* أرصدة الناس عندنا */
R("globalThis.TB=[db.charges,db.tx];db.charges=[...db.charges];db.tx=[...db.tx];ui.db=ui.dq=ui.dz='';IX=null;globalThis.G0=cashOf({book:'general'}).ILS||0;balForm('');FM.save({...FM.v,pid:'new:صاحب رصيد',amt:700,note:'باقي حساب قديم'});balForm('');FM.save({...FM.v,pid:'new:صاحب رصيد',amt:300,note:'أمانة',cash:'in'});globalThis.BC=db.charges.slice(-2);globalThis.BP=BC[0].pid;IX=null");
ok('إضافة رصيد مع ملاحظة',R("return allDue(BP,'them').ILS===1000&&BC[0].pid===BC[1].pid&&BC[0].note==='باقي حساب قديم'&&r2((cashOf({book:'general'}).ILS||0)-G0)===300"));
R("ui.debts='them'");ok('شاشة الأرصدة تعرض الملاحظات',R("const h=V.debts();return h.includes('باقي حساب قديم')&&h.includes('أمانة')&&!h.includes('undefined')&&!h.includes('NaN')"));
R("addTx({dir:'out',cat:'payout',book:'general',pid:BP,amt:400});globalThis.BT1=db.tx.at(-1);IX=null;balForm('',BC[0]);globalThis.C6=[FM.check({...FM.v,amt:399}),FM.check({...FM.v,amt:500})];FM.save({...FM.v,amt:500,note:'ملاحظة معدلة'});IX=null");
ok('تعديل الرصيد وملاحظته',R("return !!C6[0]&&!C6[1]&&allDue(BP,'them').ILS===400&&BC[0].note==='ملاحظة معدلة'"));
R("const k=receipt;receipt=()=>{};balPay(BT1.id);globalThis.C7=[FM.check({...FM.v,amt:801}),FM.check({...FM.v,amt:800})];FM.save({...FM.v,amt:100});receipt=k;IX=null");
ok('تعديل ما استلمه',R("return !!C7[0]&&!C7[1]&&allDue(BP,'them').ILS===700"));
R("balForm('',BC[1]);globalThis.C8=FM.v.cash;FM.save({...FM.v,cash:'old'});IX=null");ok('إلغاء دخول الخزينة',R("return C8==='in'&&!db.tx.some(t=>t.ref===BC[1].id)&&allDue(BP,'them').ILS===700"));
ok('كشف الرصيد',R("let D;const k=docModal;docModal=d=>{D=d};balStmt(BP);docModal=k;return D.rows.length===3&&D.total[1].includes('700')"));
ok('حق المالك يظهر مع الأرصدة',R("return owedList().some(x=>x.p.id===OB.terms[0].pid&&x.rent.ILS>0)"));
R("ui.dz='all';V.debts();ui.dz='';ui.dq='معدلة'");ok('إكسل الأرصدة فيه الملاحظات',R("const a=owedRows();return a.some(r=>r[2]==='ملاحظة معدلة'&&r[5]===500)&&a.some(r=>r[2].includes('الإيجارات'))&&a.every(r=>r.length===7)"));
ok('البحث بالملاحظة',R("return V.debts().includes('صاحب رصيد')"));
R("ui.dq='';ui.debts='us';V.debts();[db.charges,db.tx]=TB;IX=null");
/* المياه والكهرباء من الوحدات المؤجرة */
R("globalThis.TB=[db.leases,db.tx,db.charges,db.buildings];db.tx=[...db.tx];db.charges=[];db.buildings=[{id:'eb',name:'عمارة عداد',units:[{id:'e1',type:'شقة',name:'1'},{id:'e2',type:'حاصل',name:'2'}]}];const L=(id,p,u,x)=>({id,pid:p,bid:'eb',uid:u,unit:u,cur:'ILS',rents:[{from:thisM(),v:100}],start:thisM(),sd:thisM()+'-01',months:12,day:1,...x});db.leases=[L('z1',PA,'e1'),L('z2',PA,'e2'),L('z0',PB,'e1',{ended:'2020-01'})];IX=null;db.charges.push({id:'r0',book:'elec',kind:'reading',pid:PB,lid:'z0',uid:'e1',prev:0,curr:50,price:1,amt:50,date:'2020-01-01',time:''});A.reading();globalThis.E=[FM.v.src,FM.v.bid,FM.check({...FM.v,curr:9,prev:0}),FM.change('lid',{...FM.v,lid:'z1'}),FM.change('lid',{...FM.v,lid:'z2'}),FM.fields.find(f=>f.k==='uc').h({...FM.v})]");
ok('القراءة تختار الوحدات المؤجرة فقط',R("return E[0]==='u'&&E[1]==='eb'&&!!E[2]&&E[5].includes('شقة 1')&&E[5].includes('حاصل 2')&&!E[5].includes('data-v=\"z0\"')"));
ok('القراءة السابقة تتبع عداد الوحدة',R("return E[3].pid===PA&&E[3].prev===50&&E[4].prev===0"),R("return JSON.stringify([E[3],E[4]])"));
R("FM.save({...FM.v,lid:'z1',pid:PA,prev:50,curr:80,price:2});IX=null;A.refill();FM.save({...FM.v,lid:'z2',pid:PA,amt:15});IX=null");
ok('الفاتورة على المستأجر مع مكانه',R("const c=db.charges.at(-2);return c.pid===PA&&c.uid==='e1'&&c.amt===60&&c.place==='عمارة عداد - شقة 1'&&db.charges.at(-1).uid==='e2'&&bal(PA,'elec').ILS===60"));
R("ui.utils='elec'");ok('الشاشة تعرض الوحدة',R("return V.utils().includes('عمارة عداد - شقة 1')"));
R("A.reading(db.charges.at(-2).id)");ok('تعديل القراءة يبقي الوحدة',R("return FM.v.src==='u'&&FM.v.lid==='z1'&&!FM.check({...FM.v})"));
R("A.reading();globalThis.E2=FM.check({...FM.v,src:'p',curr:5,prev:0});db.leases=[];A.reading();globalThis.E3=[FM.v.src,FM.fields.some(f=>f.k==='bid')]");ok('مشترك آخر، وبلا عقود يبقى الاختيار بالاسم',R("return !E2&&E3[0]==='p'&&!E3[1]"));
R("ui.utils='loss';V.utils();ui.utils='water';V.utils();[db.leases,db.tx,db.charges,db.buildings]=TB;IX=null");
/* ديون المشاريع وكل الأقسام في صفحة «لنا» */
R("globalThis.TB=[db.charges,db.tx,db.books];db.charges=[...db.charges];db.tx=[...db.tx];db.books=[...db.books];ui.db='';ui.dq='';A.proj();FM.save({...FM.v,name:'مشروع دين'});globalThis.DB=db.books.at(-1);const T=(c,d,a,n)=>addTx({dir:d,cat:c,book:DB.id,amt:a,note:n});T('expense','out',900,'حديد د');T('expense','out',500,'خاص د');T('income','in',300,'دفعة د');IX=null;ui.debts='us';globalThis.owe=()=>{IX=null;return projOwe(db.books.find(b=>b.id===DB.id)).ILS||0}");
ok('دين المشروع يظهر في لنا والإكسل',R("const h=V.debts();return owe()===1100&&h.includes('مشروع دين')&&h.includes('الديون حسب القسم')&&!/undefined|NaN/.test(h)&&debtRows('us').some(r=>r[2]==='باقي مشروع دين'&&r[3]===1100)"),R("return owe()"));
ok('كل قسم مجموعه في لنا مثل صفحته',R("const f=fundAll().reduce((s,x)=>s+x.due,0);return fundM()!==thisM()||Math.abs((bookDue('fund').ILS||0)-f)<.01"),R("return JSON.stringify([bookDue('fund'),fundAll().reduce((s,x)=>s+x.due,0)])"));
R("const t=db.tx.find(t=>t.note==='خاص د');A.costE(t.id);FM.save({...FM.v,me:true})");ok('الشخصي لا يُحسب ديناً ويمكن إرجاعه',R("const a=owe();ui.debts='proj';ui.pj=DB.id;const h=V.debts();const t=db.tx.find(t=>t.note==='خاص د');A.costE(t.id);const m=FM.v.me;FM.save({...FM.v,me:false});return a===600&&h.includes('شخصي، لا يُحسب على المشروع')&&m===true&&owe()===1100"));
R("globalThis.SB0=sendBox;globalThis.SX=null;sendBox=(p,t)=>{SX=[p.id,t]};globalThis.PH0=P(PA).phone;FM.title='';A.projR(DB.id);globalThis.AK=!SX;FM.save({...FM.v,pid:PA,phone:'0599000000'});globalThis.S1=SX;SX=null;IX=null;A.projR(DB.id);globalThis.S2=SX");
ok('تذكير دين المشروع: يسأل عن صاحبه أول مرة ثم يرسل مباشرة',R("return AK&&S1[0]===PA&&S1[1].includes('مشروع دين')&&S1[1].includes('1,100')&&S1[1].includes('300')&&!/undefined|NaN|التكلفة/.test(S1[1])&&S2[0]===PA&&V.debts().includes('data-a=\"projR\"')"),R("return JSON.stringify([AK,S1,S2])"));
R("sendBox=SB0;P(PA).phone=PH0;ui.pj='';ui.debts='us'");
R("A.proj(DB.id);FM.save({...FM.v,val:2000,pid:PA})");ok('الباقي من القيمة المتفق عليها',R("return owe()===1700"),R("return owe()"));
R("db.charges.push({id:uid('c'),book:DB.id,side:'us',pid:PA,amt:700,cur:'ILS',date:today(),note:'مسجل'})");ok('الدين المسجل على شخص لا يُحسب مرتين',R("return owe()===1000&&usDue(db.books.find(b=>b.id===DB.id)).ILS===1700"));
R("A.proj(DB.id);FM.save({...FM.v,own:true})");ok('المشروع الخاص بنا ليس ديناً',R("return owe()===0"));
R("ui.pj='';ui.debts='us';[db.charges,db.tx,db.books]=TB;IX=null");
/* رفع مشروع من إكسل (بيانات وهمية) */
R("globalThis.TB=[db.charges,db.tx,db.books];db.tx=[...db.tx];db.books=[...db.books];globalThis.XM=[['حسابات مشروع تجربة'],['300','0','1,160','20','التاريخ','البند','المكان','ملاحظات','تنفيذ'],['وارد','','مصروف'],['شيكل ','دولار','شيكل','دولار'],['','','50','','','رسوم','م','','س'],['','','700','','46274','حديد','م','','س'],['','','400','','46275',' حديد','م','','س'],['','','','20','46275','نقل','م','','س'],['','','10','','46276','قهوة','م','شخصي فلان','س'],['300','','','','46277','دفعة أولى','م','','س'],['','','','','46277','بلا مبلغ','م']];globalThis.RS5=readSheet;readSheet=async()=>XM;ui.pj='';globalThis.CB=JSON.stringify(cashOf());globalThis.MD=modal;globalThis.projPrev0=projPrev;projPrev=()=>projDup(PX.rows,PX.to)");
await a2.run("projFile({name:'مشروع تجربة.xlsx'})");
ok('قراءة ملف المشروع',R("return PX.rows.length===6&&PX.rows[0].nod===1&&PX.rows[0].date==='2026-09-09'&&PX.rows.find(r=>r.cur==='USD').amt===20&&PX.rows[4].kind==='me'&&PX.bad.join()==='11'&&PX.cols.filter(c=>c.tot).map(c=>c.tot).join()==='300,1160,20'"),R("return JSON.stringify(PX)"));
R("globalThis.KA=ask;globalThis.AM='';ask=(a,b,c,f)=>{AM=b};const n=db.tx.length;projImp();globalThis.N0=db.tx.length===n&&!!PX");ok('لا يُحفظ شيء قبل التأكيد، والرسالة تعرض الرصيد',R("return N0&&PX.cash==='cash'&&AM.includes('الرصيد بعد الإضافة')"),R("return AM"));
R("ask=(a,b,c,f)=>f();PX.cash='n';projImp();IX=null;globalThis.XB=db.books.at(-1)");ok('رفع المشروع بدون تأثير على الخزينة',R("const s=projSum(XB);return s.cost.ILS===1150&&s.cost.USD===20&&s.got.ILS===300&&XB.its.length===3&&XB.name==='مشروع تجربة'&&JSON.stringify(cashOf())===CB&&histNet(XB.id).ILS===-860"),R("return JSON.stringify([projSum(XB).cost,XB.its,histNet(XB.id)])"));
R("ui.debts='proj';ui.pj=XB.id");ok('صفحة المشروع المرفوع',R("const h=V.debts();return h.includes('للتوثيق، بدون خزينة')&&h.includes('تنفيذ: س')&&!/undefined|NaN/.test(h)"));
await a2.run("projFile({name:'مشروع تجربة.xlsx'})");ok('رفع الملف مرتين لا يكرر',R("return PX.to===XB.id&&PX.rows.every(r=>r.dup)"));
R("globalThis.C0=cashOf().ILS||0;globalThis.PR=V.debts().includes('أضفها على الخزينة');A.projCash(XB.id);globalThis.IH=FM.fields[1].h(FM.v);FM.save(FM.v);IX=null");ok('إضافة المسجل للتوثيق على الخزينة',R("return PR&&IH.includes('وارد')&&Math.abs((cashOf().ILS||0)-C0+860)<.01&&!histTx(XB.id).length&&projSum(XB).cost.ILS===1150&&!V.debts().includes('أضفها على الخزينة')"),R("return JSON.stringify([C0,cashOf(),IH])"));
R("db.books=db.books.filter(b=>b!==XB);db.tx=db.tx.filter(t=>t.book!==XB.id);IX=null");await a2.run("projFile({name:'مشروع تجربة.xlsx'})");R("globalThis.C0=cashOf({acc:'cash'}).ILS||0;projImp();IX=null");ok('الرفع يدخل على الخزينة مباشرة',R("return Math.abs((cashOf({acc:'cash'}).ILS||0)-C0+860)<.01&&!db.tx.some(t=>t.hist)"));
R("ask=KA;PX=null;readSheet=RS5;projPrev=projPrev0;ui.pj='';ui.debts='us';[db.charges,db.tx,db.books]=TB;IX=null");
/* بنود المشروع وتكاليفه */
R("globalThis.TB=[db.charges,db.tx,db.books];db.charges=[...db.charges];db.tx=[...db.tx];db.books=[...db.books];ui.db='';IX=null;A.proj();FM.save({...FM.v,name:'مشروع فحص',val:5000});globalThis.PJ=db.books.at(-1);A.itF(PJ.id+':');FM.save({...FM.v,name:'حديد',est:1000});globalThis.C9=(A.itF(PJ.id+':'),FM.check({...FM.v,name:' حديد '}));FM.save({...FM.v,name:'عمال',est:500});globalThis.PJ=db.books.at(-1);globalThis.I1=PJ.its[0].id;A.costF(PJ.id+':'+I1);globalThis.C10=[FM.v.it,FM.check({...FM.v,how:'debt'})];FM.save({...FM.v,amt:700,note:'حديد أول'});A.costF(PJ.id+':'+I1);FM.save({...FM.v,amt:600,note:'حديد ثان',how:'debt',pid:PA});A.costF(PJ.id+':');FM.save({...FM.v,it:'',amt:50,note:'نقل'});A.pinF(PJ.id+':');FM.save({...FM.v,amt:2000});IX=null;globalThis.PS=()=>{IX=null;const x=projSum(db.books.find(b=>b.id===PJ.id));return[x.val,x.est,x.cost,x.got,x.profit,x.owe].map(m=>m.ILS||0).join()}");
ok('ملخص المشروع',R("return PS()")==='5000,1500,1350,2000,3650,600'&&R("return !!C9&&C10[0]===I1&&!!C10[1]"),R("return PS()"));
ok('الدين على المشروع يظهر في أرصدة الناس',R("return (bal(PA,PJ.id,'them').ILS||0)===600&&cashOf({book:PJ.id}).ILS===1250"));
R("ui.debts='proj';ui.pj=PJ.id");ok('صفحة المشروع',R("const h=V.debts();return h.includes('تجاوز المقدر')&&h.includes('حديد أول')&&h.includes('تكاليف بدون بند')&&!/undefined|NaN/.test(h)"),R("return (V.debts().match(/.{60}(undefined|NaN).{40}/)||[])[0]"));
R("const t=db.tx.find(t=>t.note==='حديد أول');A.costE(t.id);FM.save({...FM.v,amt:300})");ok('تعديل التكلفة',R("return PS()")==='5000,1500,950,2000,4050,600');
R("const c=db.charges.at(-1);A.costE(c.id);FM.save({...FM.v,how:'paid'})");ok('تحويل الدين إلى مدفوع',R("return PS()")==='5000,1500,950,2000,4050,0'&&R("return !bal(PA,PJ.id,'them').ILS"));
R("const t=db.tx.find(t=>t.note==='حديد ثان');A.costE(t.id);FM.save({...FM.v,how:'debt'});addTx({dir:'out',cat:'payout',book:PJ.id,pid:PA,amt:200});IX=null;A.costE(db.charges.at(-1).id);globalThis.C11=[FM.check({...FM.v,amt:100}),FM.check({...FM.v,amt:200})]");ok('السداد لا يُحسب تكلفة مرتين ويحمي التعديل',R("return PS()")==='5000,1500,950,2000,4050,400'&&R("return !!C11[0]&&!C11[1]"));
R("const k=ask;ask=(a,b,c,f)=>f();A.itDel(PJ.id+':'+I1);ask=k");ok('حذف البند يبقي تكاليفه',R("const b=db.books.find(b=>b.id===PJ.id);return b&&b.its.length===1")&&R("return PS()")==='5000,500,950,2000,4050,400');
R("addTx({dir:'out',cat:'transfer',acc:'cash',book:PJ.id,ref:'trX',amt:70});addTx({dir:'in',cat:'transfer',acc:'bank',book:'general',ref:'trX',amt:70});IX=null;globalThis.O0=[db.tx.length,db.charges.length,projAll(PJ.id).T.length,projAll(PJ.id).C.length,cashOf().ILS||0,cashOf({book:PJ.id}).ILS||0];const k=ask;ask=(a,b)=>{AM=b};A.projDel(PJ.id);globalThis.O1=db.books.some(b=>b.id===PJ.id)&&db.tx.length===O0[0];ask=(a,b,c,f)=>f();A.projDel(PJ.id);ask=k;IX=null");
ok('حذف المشروع لا يتم قبل التأكيد والرسالة توضح الأثر',R("return O1&&AM.includes('التكاليف: 3')&&AM.includes('ديون علينا لم تُسدد')&&AM.includes('رصيد كاش')&&!/undefined|NaN/.test(AM)"),R("return AM"));
ok('حذف المشروع يحذف حركاته وديونه فقط',R("return !db.books.some(b=>b.id===PJ.id)&&![...db.tx,...db.charges].some(t=>t.book===PJ.id)&&!db.tx.some(t=>t.ref==='trX')&&db.tx.length===O0[0]-O0[2]&&db.charges.length===O0[1]-O0[3]&&Math.abs((cashOf().ILS||0)-(O0[4]-O0[5]-70))<.01"),R("return JSON.stringify([O0,db.tx.length,db.charges.length,cashOf()])"));
R("ui.pj='';V.debts();ui.debts='us';[db.charges,db.tx,db.books]=TB;IX=null");
/* حذف عقد عليه دفعات */
R("globalThis.TB=[db.leases,db.tx];db.leases=[...db.leases];db.leases.push({id:'z1',pid:PA,bid:SB.id,unit:'z',cur:'ILS',rents:[{from:'2020-01',v:100}],start:'2020-01',sd:'2020-01-01',months:1,day:1,ended:'2020-01'});db.tx=[...db.tx];addTx({dir:'in',cat:'receipt',book:'rent',pid:PA,lid:'z1',amt:100});db.tx.push({id:'old1',dir:'in',cat:'receipt',book:'rent',pid:PA,cur:'ILS',acc:'cash',st:'ok',amt:70,month:'2020-01',date:'2020-01-05'});globalThis.N0=db.tx.length;const k=ask;ask=(a,b,c,f)=>{globalThis.MSG=b;f()};A.leaseDel('z1');ask=k");
ok('حذف العقد يحذف دفعاته وحدها',R("return !db.leases.some(l=>l.id==='z1')&&db.leases.length===3&&db.tx.length===N0-2&&MSG.includes('170')&&db.tx.some(t=>t.lid==='s1')&&db.tx.some(t=>t.lid==='o1')"),a2.run('MSG'));
R("[db.leases,db.tx]=TB");
for(const v of['due','leases','end','build'])try{a2.run("ui.rent='"+v+"';V.rent()")}catch(x){ok('صفحة العقارات '+v,false,x.message)}
R("db=JSON.parse(keep[0]);form=keep[1];modal=keep[2];IX=null;ui.rent='due';persist();render()")}
for(const v of['home','stall','family','fund','utils','rent','debts','cash','reports','msg','settings'])try{a2.run(`V.${v}()`)}catch(x){ok('عرض '+v,false,x.message)}
/* الدخول المباشر بكلمة مرور يحفظها المتصفح */
{let V=null;const open=async()=>{const d=await device();d.run("globalThis.PSA=0;globalThis.PasswordCredential=function(o){Object.assign(this,o,{type:'password'})}");d.c=d.run('globalThis');d.c.navigator.credentials={get:async()=>V,store:async c=>{V=c},preventSilentAccess:async()=>{d.run('PSA++')}};return d},w=t=>new Promise(r=>setTimeout(r,t));
 let d=await open();await w(250);ok('بلا كلمة محفوظة تبقى شاشة الدخول',d.run('!me'));
 await d.act('cIn',acc('admin'));ok('بعد الدخول يُعرض على المتصفح حفظ الكلمة',d.run('!!me')&&V?.id==='admin@example.test'&&V.password==='test-pass-1');
 d.vals={};await d.run('A.lock()');for(let i=0;i<40&&d.run('!!me');i++)await w(50);await d.run('Cloud.autoIn()');await w(100);ok('بعد الخروج لا دخول تلقائي',d.run('!me&&PSA===1'));
 d=await open();d.vals={c_e:'x'};await w(300);ok('لا يقاطع من يكتب بيانات أخرى',d.run('!me'));
 d=await open();for(let i=0;i<60&&!d.run('!!me');i++)await w(50);ok('فتح الصفحة يُدخل مباشرة بالكلمة المحفوظة',d.run('me?.name')==='المدير',JSON.stringify([...d.log]));
 V={...V,password:'wrong'};d=await open();await w(400);ok('كلمة محفوظة قديمة لا تُدخل',d.run('!me')&&String([...d.log].at(-1)).includes('غير صحيحة'),JSON.stringify([...d.log]))}
console.log(fails?`\n${fails} FAILED`:'\nALL PASSED');process.exit(fails?1:0);
