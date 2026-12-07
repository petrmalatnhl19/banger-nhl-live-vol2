/* Visual CSS parameters only. No application data or network access. */
(()=>{'use strict';
function iceTexture(seed,compact){
 let state=seed>>>0;
 const next=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
 const n=(a,b)=>a+(b-a)*next(),f=v=>Number(v.toFixed(2)),hex=v=>Math.round(v).toString(16).padStart(2,"0"),clamp=v=>Math.max(1,Math.min(99,v));
 const tracks=[],powder=[];
 const line=(angle,x,y,w,h,alpha,width)=>`linear-gradient(${f(angle)}deg,transparent calc(50% - ${f(width+.55)}px),#08243845 calc(50% - ${f(width)}px),#d9f6ff${hex(alpha)} 50%,transparent calc(50% + ${f(width)}px)) ${f(x)}% ${f(y)}%/${f(w)}% ${f(h)}% no-repeat`;
 const arc=(cx,cy,rx,ry,x,y,w,h,alpha)=>`radial-gradient(ellipse ${f(rx)}% ${f(ry)}% at ${f(cx)}% ${f(cy)}%,transparent calc(100% - 1.2px),#08243850 calc(100% - .7px),#d6f4ff${hex(alpha)} 100%,transparent calc(100% + .55px)) ${f(x)}% ${f(y)}%/${f(w)}% ${f(h)}% no-repeat`;
 const groups=compact?3:7;
 for(let i=0;i<groups;i++){
  const x=n(0,100),y=n(0,100),w=n(compact?25:22,92),h=n(22,95),a=n(33,105);
  if(i%3===0){const cx=n(-20,120),cy=next()<.5?n(-65,8):n(102,165),rx=n(65,145),ry=n(80,165);tracks.push(arc(cx,cy,rx,ry,x,y,w,h,a));if(!compact&&next()<.7)tracks.push(arc(cx+n(-4,4),cy+n(3,8),rx+n(-3,4),ry+n(3,8),x,y,w,h,a*.48));}
  else {const angle=n(8,174),width=n(.22,.62);tracks.push(line(angle,x,y,w,h,a,width));if(next()<.62)tracks.push(line(angle+n(-2,2),clamp(x+n(-5,5)),clamp(y+n(-5,5)),w*n(.77,.98),h*n(.77,.98),a*.45,width*.8));}
 }
 const side=next()<.5?1:-1, cx=side===1?n(3,16):n(84,97),cy=n(7,93),dx=side*n(14,34),dy=n(-22,22);
 for(let i=0;i<(compact?12:30);i++){const t=next(),x=clamp(cx+dx*t+n(-4,4)),y=clamp(cy+dy*t+n(-4,4));powder.push(`radial-gradient(ellipse ${f(n(.4,1.65))}px ${f(n(.35,1.05))}px at ${f(x)}% ${f(y)}%,#e9faff${hex(n(42,142)*(1-.3*t))} 22%,transparent 100%)`);}
 for(let i=0;i<4;i++){const t=(i+.3)/4;powder.push(`radial-gradient(ellipse ${f(n(12,21)+20*t)}px ${f(n(5,9)+7*t)}px at ${f(clamp(cx+dx*t))}% ${f(clamp(cy+dy*t))}%,#d1efff${hex(42-20*t)},#b2d8e90c 50%,transparent 100%)`);}
 return {tracks:tracks.join(","),powder:powder.join(",")};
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
