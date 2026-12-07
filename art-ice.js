/* Visual CSS parameters only. No application data or network access. */
(()=>{'use strict';
function iceTexture(seed,compact){
 let state=seed>>>0;
 const next=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
 const n=(a,b)=>a+(b-a)*next(),f=v=>Number(v.toFixed(2)),hex=v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,"0"),clamp=v=>Math.max(1,Math.min(99,v));
 const tracks=[],powder=[],stops=[];
 const arc=(p,offset,alpha)=>`radial-gradient(ellipse ${f(p.rx+offset)}% ${f(p.ry+offset)}% at ${f(p.cx)}% ${f(p.cy)}%,transparent calc(100% - 1.15px),#08243845 calc(100% - .7px),#d6f4ff${hex(alpha)} 100%,transparent calc(100% + .5px)) ${f(p.x)}% ${f(p.y)}%/${f(p.w)}% ${f(p.h)}% no-repeat`;
 const point=(p,t)=>({x:p.x*(1-p.w/100)+p.w*(p.cx+p.rx*Math.cos(t))/100,y:p.y*(1-p.h/100)+p.h*(p.cy+p.ry*Math.sin(t))/100});
 const visible=(p,t)=>{const x=p.cx+p.rx*Math.cos(t),y=p.cy+p.ry*Math.sin(t);return x>3&&x<97&&y>3&&y<97};
 const groups=compact?3:7, stopGroup=compact?1:3;
 for(let i=0;i<groups;i++){
  // Longer turns cross the surface; short, tighter turns collect near the edges.
  const braking=i===stopGroup, horizontal=next()<.67, side=next()<.5;
  let p,segment;
  for(let attempt=0;attempt<24;attempt++){
   const w=braking?n(35,65):n(44,94),h=compact?n(65,100):braking?n(24,49):n(38,95);
   const cx=horizontal?n(17,83):(side?n(-48,-12):n(112,148)),cy=horizontal?(side?n(-50,-12):n(112,150)):n(17,83);
   const rx=horizontal?n(48,105):Math.abs(cx-50)*n(.7,1.08),ry=horizontal?Math.abs(cy-50)*n(.7,1.08):n(48,105);
   p={x:braking?(side?n(0,30):n(70,100)):n(0,100),y:n(0,100),w,h,cx,cy,rx,ry};
   let run=[],best=[];
   for(let j=0;j<=144;j++){const t=2*Math.PI*j/144;if(visible(p,t)){run.push(t);if(run.length>best.length)best=run.slice();}else run=[];}
   if(best.length>=7){segment=best;break;}
  }
  if(!segment)continue;
  const alpha=braking?n(85,123):n(28,85);
  tracks.push(arc(p,0,alpha));
  if(braking||next()<.46)tracks.push(arc(p,n(2,5),alpha*.48));
  if(braking||(!compact&&i===5)){
   const dir=next()<.5?1:-1,k=dir===1?Math.floor(segment.length*.78):Math.floor(segment.length*.22),t=segment[k],q=point(p,t);
   // Normal and tangent come from the same ellipse as the visible groove.
   const tx=-p.rx*Math.sin(t)*p.w/100*dir,ty=p.ry*Math.cos(t)*p.h/100*dir,L=Math.hypot(tx,ty)||1;
   const ux=tx/L,uy=ty/L,normal=next()<.5?1:-1;
   stops.push({x:q.x,y:q.y,ux,uy,nx:-uy*normal,ny:ux*normal});
  }
 }
 if(!tracks.length){tracks.push("radial-gradient(ellipse 75% 100% at 50% 115%,transparent 99%,#d6f4ff44 100%,transparent 101%)");}
 // Snow is deposited just outside a real braking groove, spreading along its direction.
 for(const s of stops){
  const count=compact?12:18;
  for(let i=0;i<count;i++){
   const t=next(),along=n(-3,10)*t,across=n(1,7)*(1+t*.5);
   const x=clamp(s.x+s.ux*along+s.nx*across+n(-1.5,1.5)),y=clamp(s.y+s.uy*along+s.ny*across+n(-1.5,1.5));
   powder.push(`radial-gradient(ellipse ${f(n(.45,1.65))}px ${f(n(.35,1.05))}px at ${f(x)}% ${f(y)}%,#e9faff${hex(n(58,160)*(1-.35*t))} 22%,transparent 100%)`);
  }
  for(let i=0;i<4;i++){const t=(i+.3)/4,x=clamp(s.x+s.ux*(t*9-2)+s.nx*(2+t*5)),y=clamp(s.y+s.uy*(t*9-2)+s.ny*(2+t*5));powder.push(`radial-gradient(ellipse ${f(n(12,21)+16*t)}px ${f(n(4,8)+5*t)}px at ${f(x)}% ${f(y)}%,#d1efff${hex(50-27*t)},#b2d8e90c 50%,transparent 100%)`);}
 }
 return {tracks:tracks.join(","),powder:powder.join(",")||"linear-gradient(transparent,transparent)"};
}
function installIce(){
 const selector=".section,.masthead.hero,.match-row,.game-card,.leader-row,.standing-row,.news-card,.match-center";
 const compactSelector=".masthead.hero,.match-row,.leader-row,.standing-row";
 const seen=new WeakSet();let sequence=0;
 function apply(el){if(seen.has(el))return;seen.add(el);const compact=el.matches(compactSelector);const seed=(Math.imul(++sequence,2654435761)^0x7a54c32d)>>>0;const t=iceTexture(seed,compact);el.style.setProperty("--ice-unique-tracks",t.tracks);el.style.setProperty("--ice-unique-powder",t.powder);}
 function scan(root){if(root.nodeType===1&&root.matches(selector))apply(root);root.querySelectorAll?.(selector).forEach(apply);}
 scan(document);
 new MutationObserver(records=>{for(const r of records){if(r.type==="attributes"){if(r.target.matches(selector))apply(r.target);}else for(const node of r.addedNodes)if(node.nodeType===1)scan(node);}}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});
}
installIce();
})();
