"""Verify the v2 replay data against its inputs; writes only demo/checks/."""
from pathlib import Path
import hashlib
import json
import math
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
D=json.loads((ROOT/'demo/ui/data/bundle.json').read_text())
assert D['version']=='demo_v2' and D['grid']==[0,1,5,10,20,30]
for rel,value in D['sources'].items():
    assert hashlib.sha256((ROOT/rel).read_bytes()).hexdigest()==value, rel
frames=0;near=0;gate=0;missing=0
for s in D['scenarios']:
    fs=s['frames'];assert fs and all(a['t']<b['t'] for a,b in zip(fs,fs[1:]))
    assert set(s['default_visible'])<=set(s['methods'])
    assert s['dropout']['start_s']<s['dropout']['end_s']<=s['time_end_s']
    assert all(m in D['methods'] for m in s['methods'])
    for summary in s.get('lane_summary',{}).values():
        assert summary['common_points']>=0
        if summary['common_points']:
            assert math.isfinite(summary['mae_m']) and summary['mae_m']>=0
        else:assert summary['mae_m'] is None
    for f in fs:
        assert math.isfinite(f['t'])
        for m,p in f['poses'].items():assert len(p)==3 and all(math.isfinite(v) for v in p)
        for m,lane in f['lanes'].items():
            assert len(lane['points'])==len(lane['support_mask'])==6
            for k,(point,valid) in enumerate(zip(lane['points'],lane['support_mask'])):
                assert isinstance(valid,bool)
                assert valid==(point is not None),(s['id'],m,k)
                if point is not None:assert point[0]==D['grid'][k] and len(point)==2 and all(math.isfinite(v) for v in point)
                else:missing+=1
        for m,metric in f['metrics'].items():
            assert all(v is None or (isinstance(v,(float,int)) and math.isfinite(v)) for v in metric.values())
            if 'position_error_m' in metric:
                ref=np.asarray(f['poses']['Reference']);p=np.asarray(f['poses'][m])
                assert abs(np.linalg.norm(p[:2]-ref[:2])-metric['position_error_m'])<2e-7
            if metric.get('lane_mae_5_10m') is not None:
                y=f['lanes'][m]['points'];ref=f['lanes']['Reference']['points']
                assert all(y[k] and ref[k] for k in [2,3])
                value=sum(abs(y[k][1]-ref[k][1]) for k in [2,3])/2
                assert abs(value-metric['lane_mae_5_10m'])<2e-7
        g=f['gate']
        if g:
            gate+=1
            assert len(g['alphas'])==3 and all(0<=v<=1 for v in g['alphas'])
            assert np.allclose(np.asarray(g['bounded_rate'])*g['alphas'],g['applied_rate'],atol=1e-10)
            assert g['decision_relative_s']<=1e-8
        if f['c2']:
            assert f['poses']['C2']==f['poses']['Gate']
            assert f['lanes']['C2']['support_mask']==f['lanes']['Gate']['support_mask']
            if f['c2']['near_pair_valid']:
                near+=1;assert abs(f['c2']['near_heading_change_deg'])<1e-7
        frames+=1
# Historical handover paths were reorganized after v1. Keep the old manifest
# intact; diagnose it separately rather than claiming all old paths still pass.
h=json.loads((ROOT/'outputs/C2_sprint3_QA_v1/handoff_manifest.json').read_text())
legacy=[]
for rel,value in h['sha256'].items():
    path=ROOT/rel
    if not path.exists():legacy.append(dict(path=rel,status='historical_path_missing'))
    elif hashlib.sha256(path.read_bytes()).hexdigest()!=value:legacy.append(dict(path=rel,status='historical_hash_changed'))
result=dict(status='PASS',version='demo_v2',scenarios=len(D['scenarios']),frames=frames,source_hashes_verified=len(D['sources']),
            gate_samples=gate,near_pair_checks=near,invalid_points_preserved=missing,source_unchanged=True,
            historical_manifest_audit=dict(entries=len(h['sha256']),unmatched_old_paths=legacy),new_training=False)
(ROOT/'demo/checks/bundle.json').write_text(json.dumps(result,indent=2))
print({k:v for k,v in result.items() if k!='historical_manifest_audit'})
