// Check-only page: native DOM and Canvas, deterministic animation timestamps.
// Production requestAnimationFrame is unchanged. Chromium CLI virtual time does
// not reliably advance compositor rAF; the harness supplies 16 ms callbacks.
const fs=require('fs');
let html=fs.readFileSync('demo/ui/index.html','utf8');
const harness=`<script>
window.__drEarlyErrors=[];
window.addEventListener('error',e=>window.__drEarlyErrors.push(String(e.error||e.message)));
window.requestAnimationFrame=fn=>setTimeout(()=>fn(performance.now()),16);
window.cancelAnimationFrame=id=>clearTimeout(id);
</script>`;
html=html.replace('<head>','<head>\n<base href="../ui/">'+harness);
html=html.replace('<script defer src="app.js"></script>','<script defer src="app.js"></script><script defer src="../checks/browser-smoke.js"></script>');
fs.writeFileSync('demo/checks/browser-runner.html',html);
console.log('Generated native DOM/Canvas check page; check-only clock is deterministic.');
const framePage=(width,height,src,check)=>`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DR responsive check</title><style>html,body{margin:0;background:#dce5ec}iframe{display:block;width:${width}px;height:${height}px;border:0;margin:0 auto}</style></head><body><iframe id="phone" title="Replay at ${width} CSS pixels" src="${src}"></iframe>${check?`<script>const timer=setInterval(()=>{try{const found=document.getElementById('phone').contentDocument.getElementById('browser-check-results');if(found){const p=found.cloneNode(true);document.body.appendChild(p);clearInterval(timer)}}catch(e){const p=document.createElement('pre');p.id='browser-check-results';p.hidden=true;p.textContent=JSON.stringify({status:'FAIL',error:String(e)});document.body.appendChild(p);clearInterval(timer)}},50);</script>`:''}</body></html>`;
fs.writeFileSync('demo/checks/phone-runner.html',framePage(390,844,'browser-runner.html',true));
fs.writeFileSync('demo/checks/tablet-runner.html',framePage(1024,768,'browser-runner.html',true));
fs.writeFileSync('demo/checks/phone-preview.html',framePage(390,1600,'../ui/index.html?case=adaptive',false));
