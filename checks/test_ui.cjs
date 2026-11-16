// Exercise application event handlers and SVG output without claiming browser layout coverage.
const fs=require('fs'),vm=require('vm'),assert=require('assert');const elements=new Map(),listeners={};let queue=[];
function el(id){if(!elements.has(id))elements.set(id,{id,innerHTML:'',textContent:'',value:0,dataset:{},attrs:{},setAttribute(k,v){this.attrs[k]=v},removeAttribute(k){delete this.attrs[k]}});return elements.get(id)}
const nav=['explorer','overview','evidence'].map(v=>Object.assign(el('nav-'+v),{dataset:{nav:v}}));const models=[0,1,2].map(v=>Object.assign(el('model-'+v),{dataset:{model:String(v)}}));
const context={console,document:{getElementById:el,querySelectorAll:s=>s==='[data-nav]'?nav:models},location:{hash:'#explorer'},requestAnimationFrame:f=>{queue.push(f);return queue.length},cancelAnimationFrame:()=>{queue=[]}};context.window=context;context.addEventListener=(k,f)=>listeners[k]=f;vm.createContext(context);
for(const f of ['data/bundle.js','charts.js','app.js'])vm.runInContext(fs.readFileSync('demo/ui/'+f,'utf8'),context,{filename:f});
assert(el('app').innerHTML.includes('Inside the camera dropout'));let scenarios=0;
for(let i=0;i<context.DEMO_DATA.scenarios.length;i++){
 el('scenario').onchange({target:{value:String(i)}});const s=context.DEMO_DATA.scenarios[i];assert(el('app').innerHTML.includes(s.id));
 for(const n of [0,Math.floor(s.frames.length/2),s.frames.length-1]){
 el('timeline').oninput({target:{value:String(n)}});assert(!/NaN|Infinity/.test(el('bev').innerHTML+el('chart').innerHTML));assert(el('time').textContent.startsWith(s.frames[n].t.toFixed(2)));}
 assert(el('next').disabled);el('back').onclick();assert(!el('next').disabled);
 el('lookahead').onchange({target:{value:'3'}});el('speed-control').onchange({target:{value:'2'}});
 models[1].onchange({target:{checked:true}});models[1].onchange({target:{checked:false}});
 el('timeline').oninput({target:{value:'0'}});el('play').onclick();assert(el('play').textContent.includes('Pause'));let f=queue.shift();f(1000);f=queue.shift();f(1600);assert(el('timeline').value>0);el('play').onclick();assert(el('play').textContent.includes('Play'));scenarios++;
}
for(const v of ['overview','evidence','explorer']){context.location.hash='#'+v;listeners.hashchange();assert(nav.find(n=>n.dataset.nav===v).attrs['aria-current']==='page')}
context.location.hash='#overview';listeners.hashchange();assert(el('app').innerHTML.includes('22.13%'));context.location.hash='#evidence';listeners.hashchange();assert(el('app').innerHTML.includes(context.DEMO_DATA.protocol));
const s=context.DEMO_DATA.scenarios[0],f=s.frames[10];fs.writeFileSync('demo/checks/bev-preview.svg',context.Viz.bev(f,context.DEMO_DATA.grid,[true,false,true]));fs.writeFileSync('demo/checks/chart-preview.svg',context.Viz.chart(s,10,2,[true,false,true]));
fs.writeFileSync('demo/checks/interactions.json',JSON.stringify({status:'PASS',scenarioHandlersTested:scenarios,routes:3,controls:['scenario','seek','previous','next','play','pause','speed','model visibility','lookahead'],svgFinite:true,environment:'Node VM with DOM contract stubs',browserRenderingTested:false},null,2));console.log('PASS: 8 scenarios, 3 routes, playback controls and finite SVG; browser layout not covered');
