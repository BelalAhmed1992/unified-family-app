// الصلاحيات التفصيلية، وعدم فقد البيانات: كل فحص يمر على قاعدة البيانات نفسها وليس على الواجهة فقط
import {B,ok,device,acc,fails} from './device.mjs';
const ck='haj_hasan_unified_v1cloud',rpc=(d,f,x)=>B.call('/rest/v1/rpc/'+f,x,'Bearer '+JSON.parse(d.disk[ck]).access),q=async(s,a)=>(await B.pg.query(s,a)).rows,rec=async id=>(await q('select data,deleted from app_records where id=$1',[id]))[0];
const P=(...k)=>({...Object.fromEntries(k.map(x=>[x,true])),v2:true}),a=await device();await a.act('cUp',{...acc('admin'),c_n:'المدير',c_c:''});const code=(await q('select code from app_orgs'))[0].code;
const setP=(d,p)=>rpc(a,'app_team_set',{p_user:JSON.parse(d.disk[ck]).uid,p_name:'موظف',p_admin:false,p_active:true,p_perms:p}),join=async(n,p)=>{const d=await device();await d.act('cUp',{...acc(n),c_n:n,c_c:code});await setP(d,p);await d.sync();return d};
await a.do(`mutate('x',()=>{db.items=[{id:'i1',name:'صنف',cat:'ق',unit:'pc',price:10,cost:6}];db.people.push({id:'p1',name:'أسرة وهمية',family:true,phone:'0590000001',nid:'111111111',deps:[{name:'و',rel:'ابن'}]},{id:'p2',name:'زبون وهمي',phone:''});
 db.buys.push({id:'b1',item:'i1',date:today(),time:'08:00',how:'pc',n:10,cost:6,per:0,qty:10,amt:60,paid:60,pid:null});addTx({id:'bt1',dir:'out',cat:'purchase',book:'stall',amt:60,ref:'b1'});addTx({id:'ex1',dir:'out',cat:'expense',book:'stall',amt:5})})`);
const bad=async(d,c,o,id)=>{const r=await rpc(d,'app_push',{p:[{c,id,base:(await q('select rev from app_records where id=$1',[id]))[0]?.rev||0,...(o?{d:{id,...o}}:{del:true})}]});return r[1]?.[0]?.s};

// 1. بائع كاشير: يبيع فقط
const c=await join('cashier',P('stall','stall.s'));
ok('البائع لا تصله التكلفة ولا المشتريات المالية',c.run("db.items[0].cost===undefined&&db.buys[0].amt===undefined&&!db.tx.some(t=>['bt1','ex1'].includes(t.id))&&stockOf('i1').left")===10,c.run('JSON.stringify([db.items,db.buys,db.tx])'));
const H=x=>c.run(`ui.stall='${x}';V.stall()`);
ok('البائع: تبويبات وأزرار البيع فقط',(h=>!/data-x="(buys|exp|pl)"|كاش البسطة|صافي ربح|data-x="debt"/.test(h)&&/readonly/.test(h)&&/saleSave/.test(h))(H('pos'))&&!/سعر الشراء|data-a="(buy|left|item|itemDel|countAll)"/.test(H('stock'))&&H('buys')===H('pos')&&!/NaN|undefined/.test(H('stock')+H('log')+H('debts')+c.run('V.home()')));
await c.do("ui.cart=[{...db.items[0],q:2}];ui.amt='1';ui.pay='cash';A.saleSave()");const sid=c.run('db.sales[0].id'),tid=c.run(`db.tx.find(t=>t.ref==='${sid}').id`);
ok('البيعة تُحفظ بالسعر المسجل دون خصم',(await rec(sid))?.data.amt===20,c.run('JSON.stringify(db.sales)'));
ok('الخادم يرفض: حذف وتعديل بيعته، والدين، والشراء، والجرد، والمصروف، والسعر',(await Promise.resolve([await bad(c,'sales',null,sid),await bad(c,'sales',{...(await rec(sid)).data,amt:1},sid),await bad(c,'tx',null,tid),await bad(c,'sales',{date:'2026-01-01',amt:5,pay:'debt',pid:'p2'},'z1'),await bad(c,'buys',{date:'2026-01-01',amt:5,item:'i1',qty:1},'z2'),await bad(c,'buys',{date:'2026-01-01',amt:0,kind:'adj',item:'i1',qty:-5},'z3'),await bad(c,'tx',{date:'2026-01-01',amt:5,dir:'out',cat:'expense',book:'stall'},'z4'),await bad(c,'items',{name:'صنف',price:1},'i1'),await bad(c,'items',null,'i1'),await bad(c,'people',{name:'اسم آخر'},'p1'),await bad(c,'people',null,'p2')])).every(x=>x==='denied'));
ok('زر التراجع لا يظهر ولا يعمل لمن لا يملكه',c.run("undo();db.sales.length")===1&&!c.run('okA("undo")'));
c.run("globalThis.T=[];toast=m=>{T.push(m)}");
// 2. التفاصيل تُفعّل منفردة
await setP(c,P('stall','stall.s','stall.t','stall.i','undo'));await c.sync();
ok('تعديل السعر بصلاحية الأصناف لا يمسح التكلفة',await (async()=>{await c.do("mutate('x',()=>{db.items[0].price=12})");const d=(await rec('i1')).data;return d.price===12&&d.cost===6})());
ok('إخفاء الصنف يحتاج الحذف',await bad(c,'items',{...(await rec('i1')).data,off:true},'i1')==='denied');
await c.do("ui.cart=[{...db.items[0],q:1}];ui.pay='debt';ui.cust='p2';A.saleSave()");const s2=c.run('db.sales.at(-1).id');ok('البيع بالدين مع صلاحيته',(await rec(s2))?.data.pay==='debt'&&a.run("1")===1);
await c.do('undo()');ok('من يملك التراجع يتراجع عن عمليته، وتبقى في المحذوفات',(await rec(s2)).deleted&&(await q("select 1 from app_history where op='del' and rec_id=$1",[s2])).length===1,JSON.stringify(await rec(s2)));
await c.do("mutate('x',()=>{P('p2').phone='0590000002'})");ok('إكمال جوال فارغ مسموح',(await rec('p2')).data.phone==='0590000002');
// 3. التعديل دون حذف
const ed=await join('editor',P('stall','stall.s','stall.e'));await ed.do(`mutate('x',()=>{db.sales.find(s=>s.id==='${sid}').amt=18})`);
ok('صلاحية التعديل تعدّل ولا تحذف',(await rec(sid)).data.amt===18&&await bad(ed,'sales',null,sid)==='denied');
ok('النسخة قبل التعديل محفوظة باسم من عدّل',await (async()=>{const h=(await q("select data,by_name from app_history where op='edit' and rec_id=$1",[sid]))[0];return h?.data.amt===20&&h.by_name==='موظف'})());
// 4. العائلة والعقارات: إضافة دون مساس بالموجود
const f=await join('famadd',P('family','family.a','rent','rent.a','debts','debts.a'));
await a.do("mutate('x',()=>{db.buildings.push({id:'bd',name:'عمارة',units:[{id:'u1',name:'1'}]});db.books.push({id:'bk',name:'مشروع',its:[{id:'i',name:'بند'}]})})");
ok('إضافة وحدة أو بند دون تغيير الموجود',await bad(f,'buildings',{name:'عمارة',units:[{id:'u1',name:'1'},{id:'u2',name:'2'}]},'bd')==='ok'&&await bad(f,'buildings',{name:'عمارة',units:[{id:'u2',name:'2'}]},'bd')==='denied'&&await bad(f,'books',{name:'مشروع',its:[]},'bk')==='denied'&&await bad(f,'people',{name:'أسرة وهمية',family:true,phone:'0590000001',nid:'111111111',deps:[]},'p1')==='denied'&&await bad(f,'people',{name:'أسرة جديدة',family:true},'p9')==='ok');
// 5. الحذف والاسترجاع
const del=await join('deleter',P('stall','stall.c','stall.d','stall.e'));await del.sync();await del.do(`A.saleDel('${sid}')`);
ok('حذف البيعة بصلاحيته',(await rec(sid)).deleted&&(await rec(tid)).deleted,JSON.stringify([...del.log]));
await a.sync();let t=(await rpc(a,'app_trash',{p_op:'del'}))[1];const ids=t.filter(x=>[sid,tid].includes(x.r)).map(x=>x.id);
ok('السلة للمدير فقط',(await rpc(del,'app_trash',{p_op:'del'}))[1].message==='NOT_ADMIN'&&(await rpc(del,'app_restore',{p_ids:ids}))[1].message==='NOT_ADMIN'&&ids.length===2);
await a.run("globalThis.ask=(x,y,z,fn)=>globalThis.W=fn();ui.set='trash';Cloud.trashHTML()");await new Promise(r=>setTimeout(r,150));const th=a.run('Cloud.trashHTML()');
ok('شاشة السلة تعرض البيعة ومعها حركتها واسم من حذف',/بيعة/.test(th)&&/سجل مرتبط/.test(th)&&/موظف/.test(th)&&/binU/.test(th)&&!/undefined|NaN/.test(th),th.slice(0,900));
a.run(`A.binU('${ids.join(',')}')`);await a.run('W');await del.sync();
ok('الاسترجاع يعيد البيعة وحركتها لكل الأجهزة',a.run(`db.sales.find(s=>s.id==='${sid}')?.amt`)===18&&a.run(`db.tx.some(t=>t.id==='${tid}')`)&&del.run(`db.sales.some(s=>s.id==='${sid}')`),JSON.stringify([...a.log].slice(-3)));
t=(await rpc(a,'app_trash',{p_op:'edit'}))[1].find(x=>x.r===sid);await rpc(a,'app_restore',{p_ids:[t.id]});await a.sync();ok('إرجاع نسخة قبل التعديل',a.run(`db.sales.find(s=>s.id==='${sid}').amt`)===20);
await a.run("ui.bin='edit';A.binR();Cloud.trashHTML()");await new Promise(r=>setTimeout(r,150));ok('شاشة التعديلات تبيّن الفرق',/المبلغ: 18 ← 20/.test(a.run('Cloud.trashHTML()')),a.run('Cloud.trashHTML()').slice(0,1500));
await a.do(`A.saleEd('${sid}')`.replace(/^/,'globalThis.form=o=>{globalThis.FF=o};'));await a.do("FF.save({amt:55,cat:'ق',note:'ن'})");await a.run('A.binR();Cloud.trashHTML()');await new Promise(r=>setTimeout(r,150));
const bi=a.run("Cloud.trashHTML()").match(/data-a="binU" data-x="([\d,]+)"/)[1];a.run(`A.binU('${bi}')`);await a.run('W');ok('إرجاع تعديل البيعة يرجع حركتها معها',bi.includes(',')&&a.run(`[db.sales.find(s=>s.id==='${sid}').amt,db.tx.find(s=>s.id==='${tid}').amt].join()`)==='20,20',bi);
// 6. المرفوض لا يضيع
await setP(c,P('stall','stall.s'));await c.sync();await c.do("mutate('x',()=>addTx({id:'dn1',dir:'out',cat:'expense',book:'stall',amt:7,note:'مصروف بلا صلاحية'}))");
t=(await rpc(a,'app_trash',{p_op:'denied'}))[1].find(x=>x.r==='dn1');ok('ما رُفض يصل المدير ولا يدخل الحسابات',t?.d.amt===7&&!(await rec('dn1'))&&!c.run("db.tx.some(t=>t.id==='dn1')"));
await rpc(a,'app_restore',{p_ids:[t.id]});await a.sync();ok('اعتماد المدير يدخله الحسابات',a.run("db.tx.find(t=>t.id==='dn1')?.amt")===7);
// 7. الخروج بدون إنترنت، ثم دخول غيره، ثم رجوعه
c.online=false;await c.do("ui.cart=[{...db.items[0],q:1}];ui.pay='cash';A.saleSave()");const s3=c.run('db.sales.at(-1).id');await c.run('A.lock()');await new Promise(r=>setTimeout(r,200));
ok('الخروج قبل الرفع',c.run('me===null&&db.sales.length')===0&&!(await rec(s3)));c.online=true;await c.act('cIn',acc('editor'));ok('حساب آخر لا يرى المعلّق لغيره',!c.run(`db.sales.some(s=>s.id==='${s3}')`)&&!(await rec(s3)));
await c.run('A.lock()');await new Promise(r=>setTimeout(r,200));await c.act('cIn',acc('cashier'));ok('عند رجوعه تُرفع بيعته المعلقة',(await rec(s3))?.data.amt===12&&c.run(`db.sales.some(s=>s.id==='${s3}')`),JSON.stringify([...c.log].slice(-5)));
// 8. إيقاف الحساب وعنده عملية لم تُرفع
c.online=false;await c.do("ui.cart=[{...db.items[0],q:3}];A.saleSave()");const s4=c.run('db.sales.at(-1).id'),cu=JSON.parse(c.disk[ck]).uid,act=x=>rpc(a,'app_team_set',{p_user:cu,p_name:'موظف',p_admin:false,p_active:x,p_perms:P('stall','stall.s')});await act(false);c.online=true;await c.sync();
ok('إيقاف الحساب يمسح النسخة ولا يُدخل البيعة',c.run('me===null')&&!(await rec(s4)));await act(true);await c.act('cIn',acc('cashier'));ok('بعد إعادة تفعيله تُرفع بيعته',(await rec(s4))?.data.amt===36);
// 9. ضياع نسخة الجهاز لا يُفهم حذفاً
await new Promise(r=>setTimeout(r,50));delete a.disk['haj_hasan_unified_v1db'];const n0=(await q('select count(*)::int n from app_records where not deleted'))[0].n,a3=await device(a.disk);await new Promise(r=>setTimeout(r,200));await a3.sync();
ok('ضياع نسخة الجهاز يُنزّلها من جديد ولا يحذف شيئاً',(await q('select count(*)::int n from app_records where not deleted'))[0].n>=n0&&a3.run('db.sales.length')>=2,a3.run('db.sales.length'));
// 10. الصلاحيات القديمة، والنسخة القديمة من التطبيق
const old=await join('legacy',{stall:true});ok('الصلاحيات القديمة: مشاهدة وإضافة دون تعديل أو حذف',old.run("can('stall.s')&&can('stall.b')&&!can('stall.e')&&!can('stall.d')&&!can('fund')")&&await bad(old,'sales',null,sid)==='denied');
ok('نسخة قديمة لا تمسح التفاصيل',(await setP(c,{stall:true}))[1]?.message==='OLD_APP');
ok('المشاهد فقط لا يكتب',await (async()=>{const v=await join('viewonly',P('stall','family','rent'));return v.run("!okA('sale')&&!okA('newP')&&V.stall().includes('الفواتير')")&&await bad(v,'sales',{date:'2026-01-01',amt:5,pay:'cash'},'v1')==='denied'&&await bad(v,'people',{name:'x',family:true,phone:'1'},'p1')==='denied'})());
// 11. نموذج الصلاحيات
ok('الدور الجاهز يعبّئ الخانات ويُحفظ كما هو',a.run("(v=>{Object.assign(v,permCh('role',v));const p=permV(v),b=permIn(p);return JSON.stringify([p,b.P_stall,permWarn(v)])})({role:'cash'})")===JSON.stringify([{stall:true,'stall.s':true,'stall.t':true,'stall.r':true,v2:true},['v','s','t','r'],'']));
ok('كل صلاحية مستعملة معرّفة',a.run("JSON.stringify(Object.entries(ACTP).flatMap(([k,f])=>[].concat(typeof f==='function'?f('x:y'):f).filter(p=>p!==ADM&&!GEN[p]&&!(SECS[p.split('.')[0]]?.[1].some(z=>z[0]===p.split('.')[1]))).map(p=>k+'='+p)))")==='[]',a.run("JSON.stringify(Object.entries(ACTP).flatMap(([k,f])=>[].concat(typeof f==='function'?f('x:y'):f).filter(p=>p!==ADM&&!GEN[p]&&!(SECS[p.split('.')[0]]?.[1].some(z=>z[0]===p.split('.')[1]))).map(p=>k+'='+p)))"));
const dr=await B.pg.transaction(async t=>{await t.exec('set local role authenticated');return t.query('select * from public.app_history')}).then(()=>false,()=>true);ok('سجل المحذوفات مغلق للوصول المباشر',dr);
console.log(fails?`\n${fails} FAILED`:'\nALL PASSED');process.exit(fails?1:0);
