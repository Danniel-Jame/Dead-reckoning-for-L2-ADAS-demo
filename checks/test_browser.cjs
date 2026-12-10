// Dependency-free real Chromium DOM/Canvas checks. No debug socket is required.
// CLI virtual time uses the deterministic clock in browser-runner.html; this
// verifies interactions and rendering, not native display cadence or 60 fps.
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert'),{spawnSync}=require('child_process'),crypto=require('crypto');
const {pathToFileURL}=require('url');
const root=path.resolve(__dirname,'../..'),checks=path.join(root,'demo/checks');
function decode(s){return s.replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');}
function resultFrom(dom){
 const match=dom.match(/<pre\b[^>]*id="browser-check-results"[^>]*>([\s\S]*?)<\/pre>/);
 if(!match)throw Error('The browser did not publish a check result.');
 const result=JSON.parse(decode(match[1]));assert.equal(result.status,'PASS',JSON.stringify(result));assert.equal(result.consoleErrors.length,0);return result;
}
const collect=process.argv.indexOf('--collect-only');let records=[];
if(collect>=0){
 for(const file of process.argv.slice(collect+1))records.push(resultFrom(fs.readFileSync(file,'utf8')));
}else{
 const prepared=spawnSync(process.execPath,[path.join(checks,'prepare_browser.cjs')],{cwd:root,encoding:'utf8'});
 if(prepared.status!==0)throw Error(prepared.stderr||prepared.stdout);
 const binary=process.env.CHROME_BIN||'/opt/google/chrome/chrome';
 const targets=[['browser-runner.html',1440,1043],['tablet-runner.html',1200,1000],['phone-runner.html',600,1000]];
 for(const [page,width,height] of targets){
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'dr-workbench-check-'));
  try{
   const args=['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check','--allow-file-access-from-files','--user-data-dir='+profile,`--window-size=${width},${height}`,'--virtual-time-budget=10000','--dump-dom',pathToFileURL(path.join(checks,page)).href];
   const run=spawnSync(binary,args,{encoding:'utf8',timeout:25000,maxBuffer:8*1024*1024});
   if(run.error)throw run.error;
   if(run.status!==0)throw Error('Chromium failed: '+run.stderr.slice(-1500));
   records.push(resultFrom(run.stdout));
  }finally{fs.rmSync(profile,{recursive:true,force:true});}
 }
}
assert(records.length>0);
const assetNames=['index.html','styles.css','app.js','data.js','scene.js','charts.js','data/bundle.js'];
const assetHashes=Object.fromEntries(assetNames.map(name=>[name,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'demo/ui',name))).digest('hex')]));
const result={status:'PASS',nativeBrowserRendering:true,animationClock:records[0].animationClock,asset_sha256:assetHashes,
 consoleErrors:[],viewports:records.map(r=>r.viewport),runs:records,nativeSixtyFpsCadenceMeasured:false};
fs.writeFileSync(path.join(checks,'browser.json'),JSON.stringify(result,null,2));
console.log('Browser PASS:',records.length,'viewports:',JSON.stringify(result.viewports));
