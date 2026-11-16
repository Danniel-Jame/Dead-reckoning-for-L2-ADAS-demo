from pathlib import Path
import hashlib,json,math
ROOT=Path(__file__).resolve().parents[2];D=json.loads((ROOT/'demo/ui/data/bundle.json').read_text());count=0
for p,h in D['sources'].items():assert hashlib.sha256((ROOT/p).read_bytes()).hexdigest()==h,p
for s in D['scenarios']:
 assert s['frames'] and all(a['t']<b['t'] for a,b in zip(s['frames'],s['frames'][1:]))
 for f in s['frames']:
  assert len(f['y'])==3 and all(len(v)==6 for v in f['y'])
  assert f['valid']==[a and b for a,b in zip(f['support'],f['referenceValid'])]
  for k,valid in enumerate(f['valid']):
   if valid:
    for j in range(3):assert abs(f['error'][j][k]-(f['y'][j][k]-f['reference'][k]))<2e-6
  count+=1
# Check the complete prior frozen handover, not only inputs used by the exporter.
H=json.loads((ROOT/'outputs/C2_sprint3_QA_v1/handoff_manifest.json').read_text())
for p,h in H['sha256'].items():assert hashlib.sha256((ROOT/p).read_bytes()).hexdigest()==h,p
r=dict(status='PASS',frames=count,scenarios=len(D['scenarios']),scientific_handoff_files_preserved=len(H['sha256']),mask_and_error_alignment=True)
(ROOT/'demo/checks/bundle.json').write_text(json.dumps(r,indent=2)+'\n');print(r)
