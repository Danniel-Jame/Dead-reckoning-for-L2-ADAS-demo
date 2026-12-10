// Dependency-free data/clock/render contracts; actual DOM tests use test_browser.cjs.
'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const context={window:{},console};context.window=context;
for(const file of ['data/bundle.js','data.js','charts.js','scene.js'])vm.runInNewContext(fs.readFileSync('demo/ui/'+file,'utf8'),context,{filename:file});
const D=context.DRData,b=D.bundle;let renders=0;
const operations=[];
const ctx=new Proxy({canvas:{width:1600},measureText:t=>({width:t.length*6})},{get:(target,key)=>key in target?target[key]:(...args)=>{assert(!args.some(x=>typeof x==='number'&&!Number.isFinite(x)),String(key));operations.push(key)}});
const canvas={width:0,height:0,getBoundingClientRect:()=>({width:800,height:420}),getContext:()=>ctx};
for(const s of b.scenarios){
 assert.equal(D.indexAt(s.frames,-Infinity),0);assert.equal(D.indexAt(s.frames,Infinity),s.frames.length-1);
 for(const t of [s.time_start_s,0,.7,2,4,s.time_end_s]){
  const i=D.indexAt(s.frames,t),f=s.frames[i];assert(i===0||f.t<=t+1e-9);
  const poses=D.visualPoses(s,i,t);
  for(const p of Object.values(poses))assert(p.every(Number.isFinite));
  for(const mode of ['motion','lane'])if(D.supports(s,mode)){
   context.DRScene.draw(canvas,s,f,poses,s.methods,mode,62,true);renders++;
  }
  for(const field of ['position_error_m','lane_mae_5_10m'])context.DRCharts.draw(canvas,s,i,s.methods,field,t);
 }
}
assert.equal(D.phase({dropout:{start_s:0,end_s:4},camera:{reacquired:null}}, {t:4.2}).key,'waiting');
const result={status:'PASS',scenarios:b.scenarios.length,finiteCanvasRenders:renders,clockBoundaryChecks:true,missingDataPreserved:true,nativeBrowserRendering:false};
fs.writeFileSync('demo/checks/interactions.json',JSON.stringify(result,null,2));console.log(result);
