"""Read-only scientific artifacts -> standalone browser demonstration bundle."""
from pathlib import Path
import hashlib,json
import numpy as np
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'demo/ui/data';OUT.mkdir(parents=True,exist_ok=True)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
read_files={}
def read(path):
 p=ROOT/path;read_files[path]=sha(p);return json.loads(p.read_text())
def clean(x):
 if isinstance(x,np.ndarray):return clean(x.tolist())
 if isinstance(x,(list,tuple)):return [clean(v) for v in x]
 if isinstance(x,dict):return {k:clean(v) for k,v in x.items()}
 if isinstance(x,float) and not np.isfinite(x):return None
 return x
summary=read('outputs/C2_full_v1/summary.json');cases=read('outputs/C2_full_v1/scenarios.json');fail=read('outputs/C2_full_v1/failure_cases.json');paired=read('outputs/C1_full_v1/paired_B_C1.json')
selected=[];seen=set()
def add(r,label):
 if r['scenario_id'] not in seen:seen.add(r['scenario_id']);selected.append((r,label))
scored=[r for r in cases if r['split']=='test' and r['primary_scorable'] and r['scores'][2]['valid_primary_points']>=80]
add(sorted(scored,key=lambda r:r['scores'][2]['primary_point_mae_m'])[len(scored)//2],'Representative')
for rule,label in [('best_delta','Improvement'),('worst_delta','Regression'),('largest_C2_error','High error'),('missing_primary','Missing support'),('no_reacquisition','No reacquisition')]:
 for r in fail['cases']:
  if r['rule']==rule and r['scenario_id'] not in seen:add(r,label);break
for device in ['b0c9d2329ad1606b','99c94dc769b5d96e']:
 for r in scored:
  if r['duration_s']==4 and r['route'].startswith(device) and r['scenario_id'] not in seen:add(r,'Long dropout');break
scenarios=[]
for row,label in selected:
 path=f"outputs/C2_full_v1/{row['tag']}/metrics.npz";read_files[path]=sha(ROOT/path)
 with np.load(ROOT/path,allow_pickle=False) as a:
  use=a['scenario_index']==int(row['scenario_id'].rsplit('_',1)[1]);i=np.flatnonzero(use)
  frames=[dict(t=(int(a['query_ns'][n])-row['start_ns'])/1e9,y=a['prediction_y_m'][n],reference=a['reference_y_m'][n],support=a['prediction_valid'][n],referenceValid=a['reference_valid'][n],error=a['error_m'][n],valid=a['valid'][n],active=a['active'][n],delta=a['delta_m'][n],speed=float(a['speed_mps'][n]),age=float(a['lane_age_s'][n])) for n in i]
 scenarios.append(dict(id=row['scenario_id'],label=label,duration=row['duration_s'],device=row['route'].split('|')[0],source=path,reacquired=row['reacquired_within_2s'],delay=row['reacquisition_delay_s'],scores=row['scores'],frames=frames))
protocol=read('outputs/C2_full_v1/protocol.json');checks=read('outputs/C2_sprint3_QA_v1/completion_checks.json');handoff=read('outputs/C2_sprint3_QA_v1/handoff_manifest.json')
data=clean(dict(version='demo_v1',summary=summary,paired=paired['statistics']['test'],scenarios=scenarios,protocol=protocol['protocol_sha256'],checks=checks,handoff=handoff['handoff_sha256'],sources=read_files,selection='Fixed mixed representative/failure rules; sample scenarios do not represent aggregate performance',grid=[0,1,5,10,20,30]))
encoded=json.dumps(data,allow_nan=False,separators=(',',':'));(OUT/'bundle.json').write_text(encoded);(OUT/'bundle.js').write_text('window.DEMO_DATA='+encoded+';\n')
assert all(sha(ROOT/p)==h for p,h in read_files.items())
(ROOT/'demo/checks/export.json').write_text(json.dumps(dict(status='PASS',scenarios=len(scenarios),source_files=len(read_files),source_unchanged=True,bundle_sha256=sha(OUT/'bundle.json')),indent=2)+'\n')
print('Export PASS:',len(scenarios),'scenarios; scientific sources unchanged')
