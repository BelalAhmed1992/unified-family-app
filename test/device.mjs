// أجهزة وهمية تشغّل كود التطبيق نفسه مقابل قاعدة البيانات نفسها، ببيانات وهمية
import vm from 'node:vm';import fs from 'node:fs';import path from 'node:path';import {backend,root} from './mock-server.mjs';
export const B=await backend();export let fails=0;export const ok=(n,c,x='')=>{if(!c)fails++;console.log((c?'PASS ':'FAIL ')+n,c?'':x)};
const html=fs.readFileSync(path.join(root,'www/index.html'),'utf8'),i=html.indexOf('<script>window.HOSTED'),main=html.slice(i+8,html.indexOf('</script>',i)),cloud=fs.readFileSync(path.join(root,'www/cloud.js'),'utf8');
export async function device(disk={},cloudOn=true){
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
export const acc=(n)=>({c_e:n+'@example.test',c_p:'test-pass-1'});
