import {readFile,writeFile,rename} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

// Import only the correctly named local paintings for existing historical moments.
export function validateWebp(b){
 if(b.length<30||b.length>250000||b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WEBP'||b.readUInt32LE(4)!==b.length-8)throw Error('Invalid WebP container or size');
 let w,h,found=false;
 for(let off=12;off+8<=b.length;){
  const type=b.toString('ascii',off,off+4),size=b.readUInt32LE(off+4),p=off+8;
  if(p+size>b.length||p+size+(size%2)>b.length)throw Error('Truncated WebP');
  if(type==='VP8X'&&size===10){if(b[p]&2)throw Error('Animation is not supported');w=1+b.readUIntLE(p+4,3);h=1+b.readUIntLE(p+7,3)}
  if(type==='VP8 '&&size>=10&&b[p+3]===0x9d&&b[p+4]===1&&b[p+5]===0x2a){const a=b.readUInt16LE(p+6)&0x3fff,c=b.readUInt16LE(p+8)&0x3fff;if(w!==undefined&&(w!==a||h!==c))throw Error('Dimension mismatch');w=a;h=c;found=true}
  if(type==='VP8L'&&size>=5&&b[p]===0x2f){const bits=b.readUInt32LE(p+1),a=1+(bits&0x3fff),c=1+((bits>>>14)&0x3fff);if(w!==undefined&&(w!==a||h!==c))throw Error('Dimension mismatch');w=a;h=c;found=true}
  if(type==='ANIM'||type==='ANMF')throw Error('Animation is not supported');
  off=p+size+(size%2);
 }
 if(!found||w!==900||h!==507)throw Error('Expected static 900 × 507 WebP image');
 return {width:w,height:h,bytes:b.length};
}
export async function promote(root=fileURLToPath(new URL('../',import.meta.url))){
 const path=resolve(root,'data/club-history.json'),h=JSON.parse(await readFile(path,'utf8'));
 const changes=[];
 for(const [code,years] of Object.entries(h.cups)){
  if(code==='DAL')continue;
  const a=years.length?h.championsArt?.[code]?.[0]:h.franchiseArt?.[code];
  if(!a?.moment||!/^[A-Z]{3}$/.test(code)||!Number.isInteger(a.moment.year))throw Error('Missing moment: '+code);
  const stem='assets/legacy/'+code.toLowerCase()+'-moment-'+a.moment.year;
  const premium=stem+'.webp',fallback=stem+'.svg';
  let b;
  try{b=await readFile(resolve(root,premium))}catch(e){if(e.code!=='ENOENT')throw e}
  if(!b){if(a.path===premium){await readFile(resolve(root,fallback));a.path=fallback;a.kind='vector';delete a.fallbackPath;changes.push(code+' restored')}continue}
  try{validateWebp(b)}catch(e){throw Error(code+': '+e.message)}
  await readFile(resolve(root,fallback));
  if(a.path!==premium||a.kind!=='ai'||a.fallbackPath!==fallback){a.path=premium;a.kind='ai';a.fallbackPath=fallback;changes.push(code+' promoted')}
 }
 if(changes.length){const tmp=path+'.tmp';await writeFile(tmp,JSON.stringify(h,null,2)+'\n');await rename(tmp,path)}
 return changes;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{const changes=await promote();console.log(changes.length?changes.join('\n'):'No new local paintings')}catch(e){console.error(e.message);process.exitCode=1}
}
