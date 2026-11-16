'use strict';
window.Viz=(()=>{
const colors=['#5574c8','#b46f22','#087f83'];
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const path=(points,x,y)=>{let d='',open=false;for(const p of points){if(p===null){open=false;continue}d+=(open?'L':'M')+x(p[0]).toFixed(2)+','+y(p[1]).toFixed(2)+' ';open=true}return d};
function bev(frame,grid,visible){let ys=[];frame.y.forEach((r,j)=>{if(visible[j])r.forEach((v,k)=>{if(frame.support[k]&&v!==null)ys.push(Math.abs(v))})});frame.reference.forEach((v,k)=>{if(frame.referenceValid[k]&&v!==null)ys.push(Math.abs(v))});const bound=Math.max(3,Math.ceil(Math.max(0,...ys))+1),sx=y=>250-y*195/bound,sy=x=>358-x*9.5;let body='';
for(let x=0;x<=30;x+=5)body+=`<line x1="40" y1="${sy(x)}" x2="460" y2="${sy(x)}" stroke="#d5e0e7"/><text x="472" y="${sy(x)+4}" font-size="10" fill="#64798a">${x} m</text>`;
for(let y=-bound;y<=bound;y+=bound/2)body+=`<line x1="${sx(y)}" y1="55" x2="${sx(y)}" y2="362" stroke="#d5e0e7" stroke-dasharray="3 5"/><text x="${sx(y)}" y="387" text-anchor="middle" font-size="10" fill="#64798a">${y.toFixed(1)}</text>`;
let ref=grid.map((x,k)=>frame.referenceValid[k]&&frame.reference[k]!==null?[frame.reference[k],x]:null);body+=`<path d="${path(ref,sx,sy)}" fill="none" stroke="#71818e" stroke-width="2.5" stroke-dasharray="6 5"/>`;
frame.y.forEach((row,j)=>{if(!visible[j])return;const pts=grid.map((x,k)=>frame.support[k]&&row[k]!==null?[row[k],x]:null);body+=`<path d="${path(pts,sx,sy)}" fill="none" stroke="${colors[j]}" stroke-width="3" stroke-linejoin="round"/>`;pts.forEach(p=>{if(p)body+=`<circle cx="${sx(p[0])}" cy="${sy(p[1])}" r="3" fill="${colors[j]}"/>`})});
body+='<path d="M250 344L242 358H258Z" fill="#20344b"/><text x="250" y="411" text-anchor="middle" font-size="11" fill="#64798a">Lateral position (m) · positive left</text>';
return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 430" role="img" aria-label="Bird’s-eye view of recorded centerline geometry at the selected timestamp">${body}</svg>`}
function chart(s,index,k,visible){const frames=s.frames,w=520,h=180,left=53,right=496,top=15,bottom=145,end=frames.at(-1).t;let max=.15;frames.forEach(f=>f.error.forEach((r,j)=>{if(visible[j]&&f.valid[k]&&Number.isFinite(r[k]))max=Math.max(max,Math.abs(r[k]))}));max=Math.ceil(max*10)/10;const x=t=>left+t/Math.max(end,.01)*(right-left),y=v=>bottom-(v+max)/(2*max)*(bottom-top);let body=`<rect x="${x(0)}" y="${top}" width="${x(Math.min(s.duration,end))-left}" height="${bottom-top}" fill="#edf3f7"/>`;
for(const v of [-max,0,max])body+=`<line x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}" stroke="#e0e7ef"/><text x="44" y="${y(v)+4}" text-anchor="end" font-size="10" fill="#607085">${v.toFixed(1)}</text>`;
for(let t=0;t<=end;t+=1)body+=`<text x="${x(t)}" y="166" font-size="10" text-anchor="middle" fill="#607085">${t}s</text>`;
for(let j=0;j<3;j++){if(!visible[j])continue;let pts=frames.map(f=>f.valid[k]&&Number.isFinite(f.error[j][k])?[f.t,f.error[j][k]]:null);body+=`<path d="${path(pts,x,y)}" fill="none" stroke="${colors[j]}" stroke-width="2"/>`}
body+=`<line x1="${x(frames[index].t)}" x2="${x(frames[index].t)}" y1="${top}" y2="${bottom}" stroke="#20344b" stroke-width="1.3"/><text x="${left}" y="12" font-size="10" fill="#607085">Signed error (m)</text>`;
return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Signed lane errors over time; shaded interval is scheduled camera dropout">${body}</svg>`}
return {bev,chart,esc};})();
