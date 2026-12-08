import {readFile,writeFile,rename} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const BASE='https://records.nhl.com/site/api/';
export const skaterMetrics=['points','goals','assists','gamesPlayed'];
export const goalieMetrics=['wins','shutouts','gamesPlayed'];
export const goalieResource='goalie-career-stats';
const name=p=>[p.firstName,p.lastName].filter(x=>typeof x==='string'&&x.trim()).join(' ').trim()||p.skaterFullName||p.goalieFullName||'';
const val=(p,k)=>p[k]??(k==='gamesPlayed'?p.games:undefined);
const decode=s=>s.replace(/&(?:nbsp|ndash|mdash|amp|apos|quot|lt|gt|rsquo|lsquo|#39|#160|#8211|#8212);/gi,m=>({'&nbsp;':' ','&ndash;':'–','&mdash;':'—','&amp;':'&','&apos;':"'",'&rsquo;':'’','&lsquo;':'‘','&quot;':'"','&lt;':'<','&gt;':'>','&#39;':"'",'&#160;':' ','&#8211;':'–','&#8212;':'—'}[m.toLowerCase()]||m)).replace(/\s+/g,' ').trim();
export function retiredNumbers(html){
 if(typeof html!=='string'||!html.trim())throw Error('Missing retired numbers');
 const first=html.split(/<p\b[^>]*>\s*<strong>\s*Honored Numbers\s*<\/strong>/i)[0];
 const entries=[...first.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map(m=>decode(m[1].replace(/<[^>]+>/g,''))).filter(x=>!/^\*\s*(Includes time with WHA|Played for original Ottawa Senators)/i.test(x));
 if(entries.length===1&&/^none\.?$/i.test(entries[0]))return [];
 if(!entries.length)throw Error('Unexpected retired-number format');
 return entries.map(x=>{const m=x.match(/^(\d{1,2})\s*[-–—:]\s*(.+)$/);if(!m||m[2].length>180)throw Error('Unparsed retired-number entry');return {number:Number(m[1]),name:m[2].replace(/\s*\([^)]*\)\s*\*?\s*$/,'').trim(),detail:m[2]};});
}
export function normalizeRows(rows,franchiseId,metrics){
 if(!Array.isArray(rows)||!rows.length)throw Error('Empty career report');
 const seen=new Set();
 const normalized=rows.map(p=>{
  const id=p.playerId,display=name(p);
  if(p.franchiseId!==franchiseId||!Number.isInteger(id)||id<=0||seen.has(id)||!display||typeof display!=='string'||(p.gameTypeId!=null&&p.gameTypeId!==2))throw Error('Invalid franchise career row');
  seen.add(id);
  const out={id,name:display};
  for(const k of metrics){const v=val(p,k);if(!Number.isInteger(v)||v<0)throw Error('Missing career metric '+k);out[k]=v;}
  if(out.gamesPlayed<1||('points' in out&&out.goals+out.assists!==out.points))throw Error('Inconsistent career totals');
  return out;
 });
 return Object.fromEntries(metrics.map(k=>[k,normalized.slice().sort((a,b)=>b[k]-a[k]||a.id-b.id).slice(0,10).map(p=>({id:p.id,name:p.name,value:p[k]}))]));
}
// NHL historical rows can have unknown totals. Never convert them to zero.
export function normalizeGoalies(rows,franchiseId){
 if(!Array.isArray(rows)||!rows.length)throw Error('Empty goalie career report');
 const seen=new Set(),missing=Object.fromEntries(goalieMetrics.map(k=>[k,0]));
 const checked=rows.map(p=>{
  const id=p.playerId,display=name(p);
  if(p.franchiseId!==franchiseId||p.gameTypeId!==2||!Number.isInteger(id)||id<=0||seen.has(id)||typeof display!=='string'||!display.trim()||(p.positionCode!=null&&p.positionCode!=='G'))throw Error('Invalid franchise goalie row');
  seen.add(id);
  const out={id,name:display};
  for(const k of goalieMetrics){
   const v=val(p,k);
   if(v==null&&k!=='gamesPlayed'){missing[k]++;continue}
   if(!Number.isInteger(v)||v<0||(k==='gamesPlayed'&&v<1))throw Error('Invalid goalie career metric '+k);
   out[k]=v;
  }
  if(out.wins>out.gamesPlayed||out.shutouts>out.gamesPlayed)throw Error('Inconsistent goalie totals');
  return out;
 });
 const rankings=Object.fromEntries(goalieMetrics.map(k=>[k,checked.filter(p=>p[k]!=null).sort((a,b)=>b[k]-a[k]||a.id-b.id).slice(0,10).map(p=>({id:p.id,name:p.name,value:p[k]}))]));
 if(goalieMetrics.some(k=>!rankings[k].length))throw Error('No reported values for a goalie ranking');
 return {rankings,missing};
}
export async function collect(seed,previous={},fetcher=fetch,now=new Date(),pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 const codes=Object.keys(seed.cups),clubs={...previous.clubs},errors=[];let limited=false,careerRequests=0,goalieRejected=null;
 async function page(resource,params={}){
  const q=new URLSearchParams(Object.entries(params).map(([k,v])=>[k,String(v)]));
  if(limited)throw Error('Deferred: upstream HTTP 429');
  if(resource.includes('career')){if(careerRequests>=(resource===goalieResource?36:20))throw Error('Deferred: historical request budget');careerRequests++;await pause(1200)}
  const response=await fetcher(BASE+resource+(q.size?'?'+q:''),{signal:AbortSignal.timeout(25000),headers:{Accept:'application/json'}});
  if(!response.ok){if(response.status===429)limited=true;if(resource===goalieResource&&[400,404].includes(response.status))goalieRejected=response.status;throw Error(resource+' HTTP '+response.status)}
  const p=await response.json();if(!Array.isArray(p.data)||!Number.isInteger(p.total)||p.total<0)throw Error('Invalid '+resource+' payload');return p;
 }
 const [franchises,details]=await Promise.all([page('franchise'),page('franchise-detail')]);
 if(franchises.data.length!==franchises.total||details.data.length!==details.total)throw Error('Incomplete franchise directory');
 const active=franchises.data.filter(f=>f.lastSeasonId===null&&codes.includes(f.teamAbbrev));
 if(active.length!==codes.length||new Set(active.map(f=>f.teamAbbrev)).size!==codes.length||new Set(active.map(f=>f.id)).size!==codes.length)throw Error('Incomplete active franchise mapping');
 async function career(resource,id,regularOnly=false){
  let rows=[],total=null;
  for(let start=0;start<5000;){
   const p=await page(resource,{cayenneExp:'franchiseId='+id+(regularOnly?' and gameTypeId=2':''),start,limit:250,sort:JSON.stringify([{property:'playerId',direction:'ASC'}])});
   if(total!==null&&p.total!==total||p.total>5000||p.total<1)throw Error('Unstable career pagination');
   total=p.total;rows.push(...p.data);start+=p.data.length;
   if(start===total)return rows;
   if(!p.data.length||start>total)throw Error('Incomplete career pagination');
  }
  throw Error('Career pagination limit');
 }
 const stamp=now.toISOString();
 // Each category retains its previous validated value on an independent source failure.
 const recent=(c,key)=>c?.[key]!==undefined&&Number.isFinite(Date.parse(c[key+'UpdatedAt']))&&now-Date.parse(c[key+'UpdatedAt'])<30*86400000;
 // Separate category passes: unavailable goalie feeds must not exhaust the skater budget.
 const ordered=key=>active.slice().sort((a,b)=>{
  const left=clubs[a.teamAbbrev],right=clubs[b.teamAbbrev];
  const age=c=>c?.[key]&&Number.isFinite(Date.parse(c[key+'UpdatedAt']))?Date.parse(c[key+'UpdatedAt']):-Infinity;
  return (age(left)<age(right)?-1:age(left)>age(right)?1:0)||a.id-b.id;
 });
 async function save(code,key,task){const c=clubs[code];try{c[key]=await task();c[key+'UpdatedAt']=stamp}catch(e){errors.push(code+' '+key+': '+e.message)}}
 for(const f of active){
  const code=f.teamAbbrev,id=f.id,prior=clubs[code];
  clubs[code]=prior?.franchiseId===id?{...prior}:{franchiseId:id};
  await save(code,'retired',async()=>{const d=details.data.find(x=>x.id===id&&x.teamAbbrev===code&&x.active===true);if(!d)throw Error('Missing active franchise detail');return retiredNumbers(d.retiredNumbersSummary)});
 }
 for(const f of ordered('skaters')){
  const code=f.teamAbbrev;
  if(!recent(clubs[code],'skaters'))await save(code,'skaters',async()=>normalizeRows(await career('skater-career-scoring-regular-season',f.id),f.id,skaterMetrics));
 }
 for(const f of ordered('goalies')){
  const code=f.teamAbbrev;
  if(recent(clubs[code],'goalies'))continue;
  if(goalieRejected){errors.push(code+' goalies: deferred after upstream HTTP '+goalieRejected);continue}
  await save(code,'goalies',async()=>{const rows=await career(goalieResource,f.id,true);if(rows.some(p=>p.gameTypeId!==2))throw Error('Missing explicit regular-season identity');const d=normalizeGoalies(rows,f.id);clubs[code].goalieMissingMetrics=d.missing;return d.rankings});
 }
 return {schema:1,checkedAt:stamp,source:BASE,clubs:Object.fromEntries(codes.map(code=>[code,clubs[code]])),errors};
}
// Read-only diagnostic: sample a single franchise without changing validated data.
export async function inspectGoalieSource(franchiseId,fetcher=fetch,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 if(!Number.isInteger(franchiseId)||franchiseId<=0)throw Error('Invalid diagnostic franchise');
 const filters=['','franchiseId='+franchiseId,'franchiseId='+franchiseId+' and gameTypeId=2'];
 const probes=[];
 for(const resource of [goalieResource,'goalie-career-totals-by-franchise']){
  for(const filter of filters){
   const q=new URLSearchParams({limit:'2'});if(filter)q.set('cayenneExp',filter);
   await pause(1200);
   try{
    const response=await fetcher(BASE+resource+'?'+q,{signal:AbortSignal.timeout(15000),headers:{Accept:'application/json'}});
    const p={resource,filter,status:response.status};
    if(response.ok){const body=await response.json();p.total=body.total;p.sample=Array.isArray(body.data)?body.data.slice(0,2):null;}
    else {p.error=(await response.text()).slice(0,600);}
    probes.push(p);if(response.status===429)return probes;
   }catch(e){probes.push({resource,filter,error:String(e.message).slice(0,300)})}
  }
 }
 return probes;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const seed=JSON.parse(await readFile('data/club-history.json','utf8'));let previous={};
 try{previous=JSON.parse(await readFile('data/club-records.json','utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
 const d=await collect(seed,previous);
 await writeFile('data/club-records.json.tmp',JSON.stringify(d));await rename('data/club-records.json.tmp','data/club-records.json');
 console.log('History import: '+Object.keys(d.clubs).length+' franchises; '+d.errors.length+' category errors');
 if(d.errors.length){
  console.error(d.errors.join('\n'));process.exitCode=1;
  if(d.errors.some(e=>e.includes(goalieResource+' HTTP 400'))&&!d.errors.some(e=>e.includes('429'))){
   const sample=Object.values(d.clubs).find(c=>Number.isInteger(c.franchiseId)&&!c.goalies);
   if(sample)console.log('GOALIE SOURCE DIAGNOSTIC '+JSON.stringify(await inspectGoalieSource(sample.franchiseId)));
  }
 }
}
