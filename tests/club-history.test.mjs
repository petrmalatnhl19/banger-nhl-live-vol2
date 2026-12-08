import test from 'node:test';import assert from 'node:assert/strict';import {retiredNumbers,normalizeRows,skaterMetrics,goalieMetrics,collect,inspectGoalieSource,normalizeGoalies} from '../scripts/refresh-club-history.mjs';
test('retired numbers preserve shared numbers and decode entities',()=>{const r=retiredNumbers('<ul><li>5 &ndash;&nbsp;Bernie Geoffrion (1950-64)</li><li>5 – Guy Lapointe (1968-82)</li></ul>');assert.equal(r.length,2);assert.equal(r[0].name,'Bernie Geoffrion');assert.equal(r[1].number,5)});
test('explicit none and invalid format',()=>{assert.deepEqual(retiredNumbers('<ul><li>None</li></ul>'),[]);assert.throws(()=>retiredNumbers(null));assert.throws(()=>retiredNumbers('<li>unexpected</li>'))});
const row=(id,points,franchiseId=15)=>({franchiseId,playerId:id,firstName:'Test',lastName:String(id),points,goals:points,assists:0,gamesPlayed:100});
test('independent top 10 and exact franchise',()=>{const rows=Array.from({length:12},(_,i)=>row(i+1,i));const d=normalizeRows(rows,15,skaterMetrics);assert.equal(d.points.length,10);assert.equal(d.points[0].id,12);assert.throws(()=>normalizeRows([row(1,1,16)],15,skaterMetrics));assert.throws(()=>normalizeRows([row(1,1),row(1,2)],15,skaterMetrics));assert.throws(()=>normalizeRows([{...row(1,1),points:3}],15,skaterMetrics))});
test('goalie totals reject playoff data',()=>{const p={playerId:1,firstName:'A',lastName:'B',franchiseId:15,gamesPlayed:2,wins:1,shutouts:0};assert.equal(normalizeRows([p],15,goalieMetrics).wins[0].value,1);assert.throws(()=>normalizeRows([{...p,gameTypeId:3}],15,goalieMetrics))});
test('failed category preserves prior data and successful retirement is updated',async()=>{const prior={clubs:{DAL:{franchiseId:15,skaters:{points:[{id:1,name:'A',value:1}]},skatersUpdatedAt:'old'}}};const fetcher=async url=>{const path=new URL(url).pathname.split('/').pop();const data=path==='franchise'?[{id:15,teamAbbrev:'DAL',lastSeasonId:null}]:path==='franchise-detail'?[{id:15,teamAbbrev:'DAL',active:true,retiredNumbersSummary:'<li>9 – Mike Modano</li>'}]:null;return data?{ok:true,json:async()=>({data,total:data.length})}:{ok:false,status:503}};const d=await collect({cups:{DAL:[1999]}},prior,fetcher,new Date(),async()=>{});assert.deepEqual(d.clubs.DAL.skaters,prior.clubs.DAL.skaters);assert.equal(d.clubs.DAL.retired[0].number,9);assert.equal(d.errors.length,2)});

test('honored numbers and source footnotes are not separate retired jerseys',()=>{const r=retiredNumbers('<ul><li>3 – Al Hamilton (1972-80)*</li><li>* Includes time with WHA’s Edmonton Oilers</li></ul><p><strong>Honored Numbers</strong></p><ul><li>9 – Other</li></ul>');assert.equal(r.length,1);assert.equal(r[0].name,'Al Hamilton')});
test('stop further requests after 429',async()=>{let calls=0;const fetcher=async url=>{calls++;const path=new URL(url).pathname.split('/').pop();const data=path==='franchise'?[{id:15,teamAbbrev:'DAL',lastSeasonId:null},{id:25,teamAbbrev:'EDM',lastSeasonId:null}]:path==='franchise-detail'?[{id:15,teamAbbrev:'DAL',active:true,retiredNumbersSummary:'<li>9 – Mike Modano</li>'},{id:25,teamAbbrev:'EDM',active:true,retiredNumbersSummary:'<li>99 – Wayne Gretzky</li>'}]:null;return data?{ok:true,json:async()=>({data,total:data.length})}:{ok:false,status:429}};const d=await collect({cups:{DAL:[1999],EDM:[1984]}},{},fetcher,new Date('2026-12-08'),async()=>{});assert.equal(calls,3);assert.equal(d.clubs.EDM.retired[0].number,99)});

test('new goalie source requests only franchise regular season and publishes validated totals',async()=>{const seen=[];const fetcher=async url=>{const u=new URL(url),path=u.pathname.split('/').pop();seen.push([path,u.searchParams.get('cayenneExp')]);let data;if(path==='franchise')data=[{id:15,teamAbbrev:'DAL',lastSeasonId:null}];else if(path==='franchise-detail')data=[{id:15,teamAbbrev:'DAL',active:true,retiredNumbersSummary:'<li>9 – Mike Modano</li>'}];else if(path==='goalie-career-stats')data=[{franchiseId:15,gameTypeId:2,playerId:99,firstName:'Test',lastName:'Goalie',gamesPlayed:100,wins:50,shutouts:4}];else data=[row(1,1)];return {ok:true,json:async()=>({data,total:data.length})}};const d=await collect({cups:{DAL:[1999]}},{},fetcher,new Date(),async()=>{});assert.equal(d.clubs.DAL.goalies.wins[0].value,50);assert.ok(seen.some(([path,filter])=>path==='goalie-career-stats'&&filter==='franchiseId=15 and gameTypeId=2'));assert.equal(d.errors.length,0)});

test('unavailable goalie endpoint is attempted only once and cannot block skater records',async()=>{
 const calls=[];const franchises=[{id:15,teamAbbrev:'DAL',lastSeasonId:null},{id:25,teamAbbrev:'EDM',lastSeasonId:null}];
 const fetcher=async url=>{
  const u=new URL(url),path=u.pathname.split('/').pop();calls.push(path);
  if(path==='goalie-career-stats')return {ok:false,status:404};
  const data=path==='franchise'?franchises:path==='franchise-detail'?franchises.map(f=>({...f,active:true,retiredNumbersSummary:'<li>9 – Test</li>'})):[row(1,1,Number(u.searchParams.get('cayenneExp').split('=')[1]))];
  return {ok:true,json:async()=>({data,total:data.length})};
 };
 const d=await collect({cups:{DAL:[1999],EDM:[1984]}},{},fetcher,new Date('2026-12-08'),async()=>{});
 assert.equal(d.clubs.DAL.skaters.points.length,1);assert.equal(d.clubs.EDM.skaters.points.length,1);
 assert.equal(calls.filter(p=>p==='goalie-career-stats').length,1);
 assert.ok(calls.lastIndexOf('skater-career-scoring-regular-season')<calls.indexOf('goalie-career-stats'));
 assert.equal(d.errors.length,2);assert.ok(d.errors.some(e=>e.includes('deferred after upstream HTTP 404')));
});
test('goalie feed without explicit regular-season identity preserves prior data',async()=>{
 const prior={clubs:{DAL:{franchiseId:15,goalies:{wins:[{id:3,name:'Previous',value:50}]},goaliesUpdatedAt:'2026-01-01'}}};
 const fetcher=async url=>{const path=new URL(url).pathname.split('/').pop();const data=path==='franchise'?[{id:15,teamAbbrev:'DAL',lastSeasonId:null}]:path==='franchise-detail'?[{id:15,teamAbbrev:'DAL',active:true,retiredNumbersSummary:'<li>9 – Test</li>'}]:path==='goalie-career-stats'?[{franchiseId:15,playerId:99,firstName:'Test',lastName:'Goalie',gamesPlayed:100,wins:50,shutouts:4}]:[row(1,1)];return {ok:true,json:async()=>({data,total:data.length})}};
 const d=await collect({cups:{DAL:[1999]}},prior,fetcher,new Date('2026-12-08'),async()=>{});
 assert.deepEqual(d.clubs.DAL.goalies,prior.clubs.DAL.goalies);assert.equal(d.clubs.DAL.goaliesUpdatedAt,'2026-01-01');assert.ok(d.errors.some(e=>e.includes('Missing explicit regular-season identity')));
});

test('goalie diagnostic is bounded, read-only and stops on rate limit',async()=>{
 const urls=[];const fetcher=async url=>{urls.push(url);return urls.length===2?{status:429,ok:false,text:async()=> 'rate limit'}:{status:200,ok:true,json:async()=>({total:1,data:[{franchiseId:15,playerId:99}]})}};
 const result=await inspectGoalieSource(15,fetcher,async()=>{});
 assert.equal(urls.length,2);assert.equal(result[0].sample[0].franchiseId,15);assert.equal(result[1].status,429);
 assert.ok(urls.every(u=>new URL(u).searchParams.get('limit')==='2'));
});

test('verified NHL goalie career response normalizes regular season franchise totals',()=>{
 const p={id:2865,activePlayer:false,firstName:'Guy',lastName:'Hebert',firstSeasonForGameType:19931994,lastSeasonForGameType:20002001,franchiseId:32,gameTypeId:2,playerId:8447715,positionCode:'G',gamesPlayed:441,wins:173,shutouts:27,teamAbbrevs:'ANA'};
 const d=normalizeRows([p],32,goalieMetrics);
 assert.deepEqual(d.wins,[{id:8447715,name:'Guy Hebert',value:173}]);
 assert.equal(d.shutouts[0].value,27);assert.equal(d.gamesPlayed[0].value,441);
 assert.throws(()=>normalizeRows([{...p,franchiseId:null}],32,goalieMetrics));
 assert.throws(()=>normalizeRows([{...p,gameTypeId:3}],32,goalieMetrics));
});

test('unknown goalie wins and shutouts are excluded independently, never imputed',()=>{
 const p={franchiseId:15,gameTypeId:2,positionCode:'G',firstName:'Test',lastName:'Goalie',gamesPlayed:100};
 const result=normalizeGoalies([{...p,playerId:1,wins:null,shutouts:3},{...p,playerId:2,wins:50,shutouts:null},{...p,playerId:3,wins:0,shutouts:0}],15);
 assert.deepEqual(result.rankings.wins.map(x=>[x.id,x.value]),[[2,50],[3,0]]);
 assert.deepEqual(result.rankings.shutouts.map(x=>[x.id,x.value]),[[1,3],[3,0]]);
 assert.equal(result.rankings.gamesPlayed.length,3);
 assert.deepEqual(result.missing,{wins:1,shutouts:1,gamesPlayed:0});
 assert.throws(()=>normalizeGoalies([{...p,playerId:1,wins:-1,shutouts:0}],15));
 assert.throws(()=>normalizeGoalies([{...p,playerId:1,wins:101,shutouts:0}],15));
 assert.throws(()=>normalizeGoalies([{...p,playerId:1,wins:null,shutouts:0}],15));
 assert.throws(()=>normalizeGoalies([{...p,playerId:1,gameTypeId:3,wins:1,shutouts:0}],15));
});

test('Franchise Legacy covers all ten non-champions without invented titles or totals',async()=>{
 const {readFile}=await import('node:fs/promises');const {runInNewContext}=await import('node:vm');
 const [source,raw,records]=await Promise.all([readFile(new URL('../arena.js',import.meta.url),'utf8'),readFile(new URL('../data/club-history.json',import.meta.url),'utf8'),readFile(new URL('../data/club-records.json',import.meta.url),'utf8')]);
 const h=JSON.parse(raw),c=JSON.parse(records).clubs;
 const start=source.indexOf('function arenaFranchiseLegacy('),end=source.indexOf('function arenaTrophyImage(',start);
 assert.ok(start>=0&&end>start);
 const pathStart=source.indexOf('function legacyArtPath('),pathEnd=source.indexOf('function arenaRetiredArt(',pathStart);
 assert.ok(pathStart>=0&&pathEnd>pathStart);
 const render=runInNewContext(source.slice(pathStart,pathEnd)+source.slice(start,end)+';arenaFranchiseLegacy',{esc:String,logo:code=>'<img data-club="'+code+'">',historyPortrait:id=>'<img data-player="'+id+'">',historyLink:()=>'' });
 const codes=Object.keys(h.cups).filter(k=>h.cups[k].length===0);
 assert.equal(codes.length,10);
 for(const code of Object.keys(h.cups)){
  const out=render(code,h,c[code]);
  if(!codes.includes(code)){assert.equal(out,'');continue}
  assert.match(out,/FRANCHISE LEGACY/);assert.match(out,/Dosud bez Stanley Cupu/);assert.ok(out.includes(c[code].skaters.points[0].name));assert.ok(out.includes(c[code].goalies.wins[0].name));assert.doesNotMatch(out,/CHAMPIONS|arena-cup-symbol/);
 }
 assert.match(render('BUF',h,null),/po načtení dat/);
 assert.equal(render('XXX',h,null),'');
 assert.match(render('BUF',{...h,franchiseArt:{BUF:{path:'assets/legacy/buf-heritage.webp'}}},c.BUF),/arena-franchise-photo/);
 assert.doesNotMatch(render('BUF',{...h,franchiseArt:{BUF:{path:'https://example.com/image.webp'}}},c.BUF),/arena-franchise-photo/);
});

test('Champions Legacy covers every winning club with matching latest title and captain',async()=>{
 const {readFile}=await import('node:fs/promises');const {runInNewContext}=await import('node:vm');
 const [source,raw]=await Promise.all([readFile(new URL('../arena.js',import.meta.url),'utf8'),readFile(new URL('../data/club-history.json',import.meta.url),'utf8')]);
 const h=JSON.parse(raw),start=source.indexOf('function arenaChampionArt('),end=source.indexOf('// ART 38R10A',start);
 assert.ok(start>=0&&end>start);
 const pathStart=source.indexOf('function legacyArtPath('),pathEnd=source.indexOf('function arenaRetiredArt(',pathStart);
 assert.ok(pathStart>=0&&pathEnd>pathStart);
 const render=runInNewContext(source.slice(pathStart,pathEnd)+source.slice(start,end)+';arenaChampionArt',{esc:String,logo:code=>'<img data-club="'+code+'">',historyLink:()=>''});
 const codes=Object.keys(h.cups).filter(k=>h.cups[k].length);
 assert.equal(codes.length,22);assert.equal(Object.keys(h.championCaptains).length,22);
 for(const [code,years] of Object.entries(h.cups)){
  const out=render(code,h,years);
  if(!years.length){assert.equal(out,'');continue}
  const record=h.championCaptains[code];assert.equal(record.year,Math.max(...years));assert.ok(record.captain);
  assert.match(out,/CHAMPIONS LEGACY/);assert.ok(out.includes(record.captain));
  assert.match(out,/arena-legacy-picture/);if(code==='DAL'){assert.match(out,/dal-1999.webp/);assert.match(out,/AI ilustrace/);assert.match(out,/arena-champion-premium/)}else if(h.championsArt[code][0].kind==='vector'){assert.match(out,/Vektorová ilustrace/);assert.match(out,/arena-champion-vector/);}else {assert.match(out,/AI ilustrace/);assert.match(out,/arena-champion-premium/);}
 }
 assert.match(render('CGY',h,h.cups.CGY),/Spolukapitáni/);
});

test('all legacy artwork exists, is local and has the expected club assignment',async()=>{
 const {readFile}=await import('node:fs/promises');
 const h=JSON.parse(await readFile(new URL('../data/club-history.json',import.meta.url),'utf8'));
 let count=0;
 for(const [code,years] of Object.entries(h.cups)){
  const art=years.length?h.championsArt?.[code]?.[0]:h.franchiseArt?.[code];
  assert.ok(art,code);assert.ok(art.path.startsWith('assets/legacy/'+code.toLowerCase()+'-'));
  if(art.kind==='vector'){
   assert.ok(art.path.endsWith('.svg'));
   const svg=await readFile(new URL('../'+art.path,import.meta.url),'utf8');
   assert.ok(svg.startsWith('<svg '));assert.ok(svg.includes('viewBox="0 0 900 507"'));assert.ok(svg.endsWith('</svg>'));
   assert.ok(!svg.includes('<script'));assert.ok(!svg.includes('href='));
  }else{
   assert.ok(code==='DAL'||art.kind==='ai');
   assert.ok(art.path.endsWith('.webp'));
   const bytes=await readFile(new URL('../'+art.path,import.meta.url));
   assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');
   assert.ok(bytes.length<250000);
  }
  count++;
 }
 assert.equal(count,32);
});

test('portrait jersey renderer covers all imported retired entries and preserves Dallas originals',async()=>{
 const {readFile}=await import('node:fs/promises');const {runInNewContext}=await import('node:vm');
 const [source,raw,records]=await Promise.all([readFile(new URL('../arena.js',import.meta.url),'utf8'),readFile(new URL('../data/club-history.json',import.meta.url),'utf8'),readFile(new URL('../data/club-records.json',import.meta.url),'utf8')]);
 const h=JSON.parse(raw),clubs=JSON.parse(records).clubs;
 const start=source.indexOf('const jerseyPalettes='),end=source.indexOf('function arenaHallOfFame(',start);
 const pstart=source.indexOf('function legacyArtPath('),pend=source.indexOf('function arenaChampionArt(',pstart);
 assert.ok(start>=0&&end>start&&pstart>=0&&pend>pstart);
 const escapeText=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const render=runInNewContext(source.slice(start,end)+source.slice(pstart,pend)+';arenaRetiredArt',{esc:escapeText});
 let count=0;const ids=new Set();
 for(const [code,c] of Object.entries(clubs)){
  for(const p of c.retired){
   const out=render(code,h,p);count++;
   assert.ok(out.includes('viewBox="0 0 267 300"'));assert.ok(out.includes('>'+p.number+'</text>'));
   assert.ok(!out.includes('https://'));assert.ok(out.includes('BANGER · LEGACY'));
   const key=out.match(/id="(jersey-[^"]+-fabric)"/)?.[1];assert.ok(key);assert.ok(!ids.has(key));ids.add(key);
   if(code==='DAL')assert.ok(out.includes('.webp'));else assert.ok(out.includes('arena-jersey-vector'));
  }
 }
 assert.ok(count>=187);
 assert.match(render('MIN',h,{number:1,name:'In Honor of Wild Fans'}),/FANS/);
});

test('BANGER Hall of Fame renders all 32 clubs from real career leaders without official membership claims',async()=>{
 const {readFile}=await import('node:fs/promises');const {runInNewContext}=await import('node:vm');
 const [source,raw,records]=await Promise.all([readFile(new URL('../arena.js',import.meta.url),'utf8'),readFile(new URL('../data/club-history.json',import.meta.url),'utf8'),readFile(new URL('../data/club-records.json',import.meta.url),'utf8')]);
 const h=JSON.parse(raw),clubs=JSON.parse(records).clubs;
 const start=source.indexOf('function arenaHallOfFame('),end=source.indexOf('function arenaTrophyArt(',start);
 assert.ok(start>=0&&end>start);
 const render=runInNewContext(source.slice(start,end)+';arenaHallOfFame',{esc:String,historyPortrait:id=>Number.isInteger(id)?'<img data-id="'+id+'">':''});
 assert.equal(Object.keys(clubs).length,32);
 for(const [code,c] of Object.entries(clubs)){
  const out=render(code,h,c);
  assert.match(out,/BANGER · HALL OF FAME/);assert.match(out,/Nejde o seznam členů oficiální Síně slávy/);
  assert.ok(out.includes(c.skaters.points[0].name));assert.ok(out.includes(c.goalies.wins[0].name));
  assert.ok(out.includes(c.skaters.points[0].value.toLocaleString('cs-CZ')));
 }
 const dal=render('DAL',h,clubs.DAL);
 assert.equal(dal.split('>Mike Modano<').length-1,1);
 assert.ok(dal.includes('Joe Nieuwendyk'));assert.ok(dal.includes('Ed Belfour'));
 assert.equal(render('XXX',{},null),'');
});

test('all 32 teams have an individual historical moment and 31 distinct new local illustrations',async()=>{
 const {readFile}=await import('node:fs/promises');
 const h=JSON.parse(await readFile(new URL('../data/club-history.json',import.meta.url),'utf8'));
 const motifs=new Set(),paths=new Set(),artwork=new Set();
 for(const [code,years] of Object.entries(h.cups)){
  const a=years.length?h.championsArt[code][0]:h.franchiseArt[code],m=a.moment;
  assert.ok(m&&m.title&&m.description&&Number.isInteger(m.year)&&m.source.startsWith('https://'),code);
  assert.ok(!motifs.has(m.motif));motifs.add(m.motif);assert.ok(!paths.has(a.path));paths.add(a.path);
  if(years.length)assert.equal(m.year,Math.max(...years));
  const bytes=await readFile(new URL('../'+a.path,import.meta.url));
  if(code!=='DAL'){
   const identity=bytes.toString('base64');assert.ok(!artwork.has(identity));artwork.add(identity);
   if(a.kind==='vector'){const svg=bytes.toString('utf8');assert.ok(svg.includes(code+' / BANGER LEGACY'));assert.ok(svg.includes('HISTORICAL ART'))}
   else{const {validateWebp}=await import('../scripts/promote-legacy-art.mjs');validateWebp(bytes);assert.equal(a.fallbackPath,'assets/legacy/'+code.toLowerCase()+'-moment-'+m.year+'.svg');await readFile(new URL('../'+a.fallbackPath,import.meta.url))}
  }
 }
 assert.equal(motifs.size,32);assert.equal(paths.size,32);assert.equal(artwork.size,31);
});

test('local painting importer is idempotent and preserves historical moment metadata',async()=>{
 const {mkdtemp,mkdir,readFile,writeFile,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const {promote,validateWebp}=await import('../scripts/promote-legacy-art.mjs');
 const root=await mkdtemp(join(tmpdir(),'banger-art-'));
 try{
  await mkdir(join(root,'assets/legacy'),{recursive:true});await mkdir(join(root,'data'));
  const a={path:'assets/legacy/buf-moment-1994.svg',kind:'vector',moment:{year:1994,title:'Moment',description:'Original facts'}};
  const h={cups:{BUF:[]},franchiseArt:{BUF:a}};const manifest=join(root,'data/club-history.json');
  await writeFile(manifest,JSON.stringify(h));await writeFile(join(root,a.path),'<svg/>');
  assert.deepEqual(await promote(root),[]);
  // Synthetic WebP frame header fixture; verifies header gate, not pixel decoding.
  const b=Buffer.alloc(30);b.write('RIFF',0);b.writeUInt32LE(22,4);b.write('WEBPVP8 ',8);b.writeUInt32LE(10,16);b[23]=0x9d;b[24]=1;b[25]=0x2a;b.writeUInt16LE(900,26);b.writeUInt16LE(507,28);
  assert.deepEqual(validateWebp(b),{width:900,height:507,bytes:30});
  const premium=join(root,'assets/legacy/buf-moment-1994.webp');await writeFile(premium,b);
  assert.deepEqual(await promote(root),['BUF promoted']);assert.deepEqual(await promote(root),[]);
  const actual=JSON.parse(await readFile(manifest,'utf8')).franchiseArt.BUF;
  assert.equal(actual.kind,'ai');assert.equal(actual.fallbackPath,a.path);assert.deepEqual(actual.moment,a.moment);
  const wrong=Buffer.from(b);wrong.writeUInt16LE(800,26);assert.throws(()=>validateWebp(wrong));
  await rm(premium);assert.deepEqual(await promote(root),['BUF restored']);
 }finally{await rm(root,{recursive:true,force:true})}
});

test('historical artwork refresh bypasses HTTP and in-memory caches and preserves last valid data',async()=>{
 const {readFile}=await import('node:fs/promises');const {runInNewContext}=await import('node:vm');
 const source=await readFile(new URL('../arena.js',import.meta.url),'utf8');
 const start=source.indexOf("const CLUB_HISTORY_RELEASE="),end=source.indexOf('async function loadClubRecords(',start);
 assert.ok(start>=0&&end>start);
 let now=1000,fail=false,version=0;const calls=[];
 const load=runInNewContext(source.slice(start,end)+';loadClubHistory',{
  Date:{now:()=>now},request:async(url,cache)=>{calls.push({url,cache});if(fail)throw Error('offline');return {schema:1,cups:Object.fromEntries(Array.from({length:32},(_,i)=>['T'+i,[]])),conn:[],version:++version}}
 });
 assert.equal((await load()).version,1);assert.equal((await load()).version,1);assert.equal(calls.length,1);
 now++;assert.equal((await load(true)).version,2);assert.equal(calls.length,2);
 assert.ok(calls.every(c=>c.cache==='no-store'&&c.url.includes('v=art38r17')));
 assert.notEqual(calls[0].url,calls[1].url);
 now+=60001;assert.equal((await load()).version,3);
 fail=true;assert.equal((await load(true)).version,3);
 assert.ok(source.includes("loadClubHistory(force||view==='history')"));
});
